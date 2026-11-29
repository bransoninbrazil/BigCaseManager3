/** 后台启动/停止（主包）：调度与监听；实际一轮跑在 ops.js。 */
import type { BackgroundTick, CheckReport, Result, StartBackgroundOptions, Store } from "../contract";
import { ROOTS } from "../../repo/contract";
import { createVaultWatch } from "../../vault-watch/contract";
import { createScheduler } from "../../scheduler/contract";
import { emit, loadOnce, rootOf, rebuild, eventSeq, repoOf, canWriteSource, canRepairWrite, type StoreRuntime } from "./source";
import { claimOrRenew, leaseStateOf } from "./lease-ops";
import { applyInspectGate } from "./inspect-gate";
import { recentWritesOf, loadStoredUndo, dropLastUndo } from "./undo-writes";

function canWrite(rt: StoreRuntime): boolean {
  return canWriteSource(rt);
}

function unavailableTick(): Result<BackgroundTick> {
  return { ok: false, error: { code: "ops_unavailable" } };
}

function tickViaOps(rt: StoreRuntime): Promise<Result<BackgroundTick>> {
  return rt.ops ? rt.ops.tickBackground(rt) : Promise.resolve(unavailableTick());
}

export function startBackgroundOp(rt: StoreRuntime, options?: StartBackgroundOptions): void {
  if (rt.bgStarted) return;
  rt.bgStarted = true;
  rt.lastDay = rt.deps.clock.storageDay(rt.deps.clock.now());
  const watch = createVaultWatch(() => {
    void (async () => {
      const ok = await loadOnce(rt);
      if (ok) emit(rt, { revision: rt.revision, seq: rt.snapshot?.seq.pending ?? 0, changed: [], reason: "watch" });
      if (canWrite(rt)) await tickViaOps(rt);
    })();
  });
  rt.watchCancel = watch.cancel;
  if (rt.deps.watchVault) {
    const root = rootOf(rt.kind).replace(/\/$/, "");
    const official = ROOTS.readonly.replace(/\/$/, "");
    const paths = [`${root}/tables`, `${root}/orders`, `${root}/people.json`, `${root}/people-local.json`, `${root}/bots-seed.json`];
    if (root !== official) paths.push(`${official}/orders`);
    rt.watchUnsub = rt.deps.watchVault(paths, () => watch.trigger());
  }
  const sched = createScheduler(() => { void tickViaOps(rt); });
  sched.start();
  rt.schedStop = () => sched.stop();
  if (options?.runFirst !== false) void tickViaOps(rt);
}

export function stopBackgroundOp(rt: StoreRuntime): void {
  rt.watchCancel?.();
  rt.watchUnsub?.();
  rt.schedStop?.();
  rt.watchCancel = undefined;
  rt.watchUnsub = undefined;
  rt.schedStop = undefined;
  rt.bgStarted = false;
}

function inspectUnavailable(): CheckReport {
  return {
    issues: [{ code: "ops_unavailable", message: "后台模块未加载" }],
    migration: "pending", unrecognized: [], repairCount: 0, canRepair: false, canUpgrade: false,
  };
}

export { leaseStateOf, claimOrRenew };

export function attachBackground(store: Store, rt: StoreRuntime): Store {
  return {
    ...store,
    leaseState: () => leaseStateOf(rt),
    claimWriter: () => claimOrRenew(rt, "claim"),
    inspectData: () => rt.ops ? rt.ops.inspectData(rt) : inspectUnavailable(),
    repairData: async (rev) => {
      if (!rt.ops) return { ok: false, error: { code: "ops_unavailable" as const } };
      const res = await rt.ops.repairData(rt, rev);
      applyInspectGate(rt);
      return res;
    },
    upgradeData: async (rev) => {
      if (!rt.ops) return { ok: false, error: { code: "ops_unavailable" as const } };
      const res = await rt.ops.upgradeData(rt, rev);
      applyInspectGate(rt);
      return res;
    },
    startBackground: (options) => startBackgroundOp(rt, options),
    stopBackground: () => stopBackgroundOp(rt),
    tickBackground: () => tickViaOps(rt),
    lastBackgroundResult: () => rt.lastBackground,
    pendingWrites: (filter) => rt.ops ? rt.ops.pendingWrites(rt, filter) : Promise.resolve({ count: 0, items: [] }),
    recentWrites: () => recentWritesOf(rt),
    undoWrite: (id) => undoWrite(rt, id),
    discardPluginQueue: (tableOrId, file) => rt.ops ? rt.ops.discardPluginQueue(rt, tableOrId, file) : Promise.resolve({ ok: false, error: { code: "ops_unavailable" } }),
  };
}

async function undoWrite(rt: StoreRuntime, id: string): Promise<Result<{ revision: number }>> {
  if (!canRepairWrite(rt)) return { ok: false, error: { code: rt.forceReadonly ? "needs_repair" : (rt.kind === "official-ro" ? "read_only_source" : "not_writer") } };
  const stored = await loadStoredUndo(rt, id);
  if (!stored) return { ok: false, error: { code: "undo_unavailable" } };
  const clock = rt.deps.clock;
  const now = clock.now();
  const day = stored.journal?.day ?? clock.storageIso(now).slice(0, 10);
  const journalLine = stored.journal?.text ?? "";
  rt.undoMute = true;
  try {
    const res = await repoOf(rt).commit((locked) => {
      const entries = [];
      for (const key of stored.keys) {
        const before = stored.files[key];
        if (typeof before !== "string") continue;
        entries.push({ key, expectSeq: locked.files[key]?.seq ?? null, text: before });
      }
      if (entries.length === 0 && stored.journal === undefined) return { ok: false as const, code: "safe_write_unavailable" as const };
      return { ok: true as const, value: { actionId: `undo-${id}`, entries, journal: { day, line: journalLine, replace: true } } };
    });
    if (!res.ok) return { ok: false, error: { code: res.code } };
    await dropLastUndo(rt);
    rt.revision += 1;
    rebuild(rt, res.value);
    emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: stored.keys, reason: "undo" });
    return { ok: true, value: { revision: rt.revision } };
  } finally {
    rt.undoMute = false;
  }
}

