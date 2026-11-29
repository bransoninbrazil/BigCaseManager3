/** 后台一轮：排单/队列/归档/续租；只读 load；结果写入 StoreEvent 与 lastBackground。 */
import type { ApplyResult, BackgroundTick, CheckReport, Result } from "../../contract";
import type { FileKey } from "../../../repo/contract";
import { parsePluginStatus } from "../../../device-lease/contract";
import { archiveOld, flushQueue, processOrders, emptyFailedRound, discardPluginFile } from "../../../orders/contract";
import { inspectSnapshot, planRepair, planUpgrade } from "../../../migrate-chain/contract";
import { emit, eventSeq, loadOnce, rebuild, repoOf, rootOf, type StoreRuntime } from "../source";
import { canWriteSource, canRepairWrite } from "../source";
import { isWritableSourceKind } from "../../../schema/contract";
import { claimOrRenew } from "../lease-ops";
import { applyLegacyQueue } from "./legacy-queue";
import { pendingWritesOp, pluginWriteOf } from "./pending";
import { listQueue } from "../../../orders/contract";
import { ROOTS } from "../../../repo/contract";

function canWrite(rt: StoreRuntime): boolean {
  return canWriteSource(rt);
}

function idsOf(rt: StoreRuntime): { createId: () => string } {
  return { createId: () => `obs_${(rt.deps.createId ?? (() => Math.random().toString(36).slice(2, 12)))()}` };
}

async function knownReceiptIds(rt: StoreRuntime): Promise<Set<string>> {
  const roots = new Set<string>([rootOf(rt.kind).replace(/\/$/, ""), ROOTS.readonly.replace(/\/$/, "")]);
  const ids = new Set<string>();
  for (const root of roots) {
    const dir = `${root}/orders-receipts`;
    let names: string[] = [];
    try { names = [...await rt.files.list(dir)]; } catch { continue; }
    for (const p of names) {
      if (!p.endsWith(".jsonl")) continue;
      let text: string;
      try { text = await rt.files.read(p); } catch { continue; }
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          const rec = JSON.parse(line) as { order_id?: string };
          if (typeof rec.order_id === "string") ids.add(rec.order_id);
        } catch { /* 跳过坏行 */ }
      }
    }
  }
  return ids;
}

async function runOrders(rt: StoreRuntime): Promise<{ orders: BackgroundTick["orders"]; changed: FileKey[] }> {
  const empty = { applied: 0, failed: 0, gap: [] as { source: string; seq: number }[], misfiled: 0, stopped: false };
  if (!rt.snapshot) return { orders: empty, changed: [] };
  const status = parsePluginStatus(rt.snapshot.files.pluginStatus?.text ?? null);
  const planned = await processOrders({
    files: rt.files,
    root: rootOf(rt.kind),
    clock: rt.deps.clock,
    deviceId: rt.deps.deviceId,
    ids: idsOf(rt),
    snapshot: rt.snapshot,
    status,
    knownIds: await knownReceiptIds(rt),
    gapMemory: rt.gapMemory,
  });
  if (planned.batch === null) return { orders: { applied: planned.round.applied, failed: planned.round.failed, gap: planned.round.gap, misfiled: planned.round.misfiled, stopped: planned.round.stopped, message: planned.round.message }, changed: [] };
  const res = await repoOf(rt).commit(() => ({ ok: true as const, value: planned.batch! }));
  if (!res.ok) {
    const fail = emptyFailedRound("写表失败或回读不符，本轮已停，未写回执", status);
    return { orders: { ...fail.round, message: fail.round.message }, changed: [] };
  }
  rt.revision += 1;
  rebuild(rt, res.value);
  const changed: FileKey[] = [...new Set<FileKey>([...planned.batch.entries.map((e) => e.key), "actions", "ordersReceipts"])];
  return {
    orders: {
      applied: planned.round.applied,
      failed: planned.round.failed,
      gap: planned.round.gap,
      misfiled: planned.round.misfiled,
      stopped: planned.round.stopped,
      message: planned.round.message,
    },
    changed,
  };
}

async function doTick(rt: StoreRuntime): Promise<Result<BackgroundTick>> {
  const lastDay = rt.lastDay;
  const today = rt.deps.clock.storageDay(rt.deps.clock.now());
  const dayChanged = lastDay !== null && lastDay !== today;
  rt.lastDay = today;
  await loadOnce(rt);
  const tick: BackgroundTick = {
    orders: { applied: 0, failed: 0, gap: [], misfiled: 0, stopped: false },
    queue: { flushed: 0 },
    archived: { moved: 0 },
    dayChanged,
  };
  const changed: FileKey[] = [];
  if (canWrite(rt)) {
    const st = parsePluginStatus(rt.snapshot?.files.pluginStatus?.text ?? null);
    const nowMs = rt.deps.clock.now().getTime();
    const exp = st.lease_expires_at ? Date.parse(st.lease_expires_at) : 0;
    if (st.writer_device === rt.deps.deviceId && (Number.isNaN(exp) || exp - nowMs < 60_000)) {
      await claimOrRenew(rt, "renew");
    }
    const ran = await runOrders(rt);
    tick.orders = ran.orders;
    changed.push(...ran.changed);
    if (!(tick.orders.stopped && tick.orders.applied === 0 && tick.orders.message?.includes("写表失败"))) {
      const q = await flushQueue(rt.files, rootOf(rt.kind), (item, donePath) => applyLegacyQueue(rt, item, donePath, changed));
      tick.queue = q;
      tick.archived = await archiveOld(rt.files, rootOf(rt.kind), rt.deps.clock);
    }
  }
  rt.lastBackground = tick;
  emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: [...new Set(changed)], reason: "background", result: tick });
  return { ok: true, value: tick };
}

export async function tickBackgroundOp(rt: StoreRuntime): Promise<Result<BackgroundTick>> {
  if (rt.tickLock) return rt.tickLock;
  const run = doTick(rt).finally(() => { rt.tickLock = undefined; });
  rt.tickLock = run;
  return run;
}

export function inspectDataOp(rt: StoreRuntime): CheckReport {
  const snap = rt.snapshot;
  if (!snap) return { issues: [], migration: "pending", unrecognized: [], repairCount: 0, canRepair: false, canUpgrade: false };
  return inspectSnapshot(snap, isWritableSourceKind(rt.kind));
}

async function commitPlan(rt: StoreRuntime, build: () => { ok: true; batch: import("../../../repo/contract").Batch | null } | { ok: false; message: string }): Promise<ApplyResult> {
  if (!canRepairWrite(rt)) return { ok: false, error: { code: rt.kind === "official-ro" ? "read_only_source" : "not_writer" } };
  const planned = build();
  if (!planned.ok) return { ok: false, error: { code: "io_failed" } };
  if (planned.batch === null) return { ok: true, revision: rt.revision, changed: [] };
  const res = await repoOf(rt).commit(() => ({ ok: true as const, value: planned.batch! }));
  if (!res.ok) return { ok: false, error: { code: res.code } };
  const changed: FileKey[] = [...new Set<FileKey>([...planned.batch.entries.map((e) => e.key), "actions"])];
  rt.revision += 1;
  rebuild(rt, res.value);
  emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed, reason: "apply" });
  return { ok: true, revision: rt.revision, changed };
}

export async function repairDataOp(rt: StoreRuntime, expectRevision: number): Promise<ApplyResult> {
  if (expectRevision !== rt.revision) return { ok: false, error: { code: "seq_conflict" } };
  if (!rt.snapshot) return { ok: false, error: { code: "io_failed" } };
  return commitPlan(rt, () => planRepair(rt.snapshot!, rt.deps.clock, idsOf(rt)));
}

export async function upgradeDataOp(rt: StoreRuntime, expectRevision: number): Promise<ApplyResult> {
  if (expectRevision !== rt.revision) return { ok: false, error: { code: "seq_conflict" } };
  if (!rt.snapshot) return { ok: false, error: { code: "io_failed" } };
  return commitPlan(rt, () => planUpgrade(rt.snapshot!, rt.deps.clock, idsOf(rt)));
}

export async function discardPluginQueueOp(rt: StoreRuntime, tableOrId: string, file?: string): Promise<Result<{ moved: string }>> {
  if (!canWrite(rt)) return { ok: false, error: { code: "read_only_source" } };
  const queued = await listQueue(rt.files, rootOf(rt.kind));
  const hit = queued.find((item) => item.origin === "plugin" && (
    file === undefined ? pluginWriteOf(item).id === tableOrId : item.table === tableOrId && item.file === file
  ));
  if (!hit) return { ok: false, error: { code: "not_found" } };
  const res = await discardPluginFile(rt.files, hit.table, hit.file);
  if (!res.ok) return { ok: false, error: { code: "io_failed" } };
  return { ok: true, value: { moved: res.moved } };
}

export { pendingWritesOp };
