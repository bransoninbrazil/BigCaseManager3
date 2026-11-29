/** store 运行时与方法：空快照、插件缓存、recover/load、source/apply/sandbox。 */
import type { FilePort, RecoverBatches, SafeWriteV2 } from "../../safe-write/contract";
import type { FileKey, Repo, Snapshot } from "../../repo/contract";
import type {
  ApplyResult, BackgroundTick, CatalogResult, ErrorCode, Op, Options, QueryResult, QuerySpec, Result, SandboxResult,
  RecentWrite, SourceKind, SourceKindInput, SourceState, Store, StoreDeps, StoreError, StoreEvent,
} from "../contract";
import type { Projection } from "../../projection/contract";
import type { GuardContext } from "../../write-guard/contract";
import type { Sandbox } from "../../sandbox/contract";
import { FILES, ROOTS, SANDBOX_DIRS, OFFICIAL_DIRS, createRepo, readSeqOf, toRepoCode } from "../../repo/contract";
import { mapSourceKind, isWritableSourceKind } from "../../schema/contract";
import { createSafeWriteV2, recoverBatches } from "../../safe-write/contract";
import { buildProjection } from "../../projection/contract";
import { checkWrite, INTERNAL_EDITION_ID } from "../../write-guard/contract";
import { createSandbox as createSandboxFactory } from "../../sandbox/contract";
import { buildOptions } from "./options";
import type { OpsApi } from "./ops-api";
import { isMobileEnqueueOp } from "./mobile-kinds";
import { applyInspectGate } from "./inspect-gate";
import { loadRecentWrites } from "./undo-writes";
import { asStoreError, contextOf, refreshPluginCache, repoOf, rootOf } from "./source-access";
import { recoverOfficial, recoverSandbox } from "./source-recovery";
export { contextOf, parseHeartbeat, refreshPluginCache, rootOf, repoOf, rawRepoOf } from "./source-access";

export function canRepairWrite(rt: StoreRuntime): boolean {
  if (rt.recoverFailed || !isWritableSourceKind(rt.kind)) return false;
  if (rt.kind === "sandbox" && !rt.sandboxExists) return false;
  try { return checkWrite(contextOf(rt)).ok; } catch { return false; }
}

export function canWriteSource(rt: StoreRuntime): boolean {
  if (rt.forceReadonly) return false;
  return canRepairWrite(rt);
}

export interface StoreRuntime {
  deps: StoreDeps;
  files: FilePort;
  kind: SourceKind;
  revision: number;
  snapshot: Snapshot | null;
  projection: Projection;
  reason: ErrorCode | undefined;
  recoverFailed: boolean;
  sandboxExists: boolean;
  enabledPlugins: readonly string[] | null;
  heartbeat: GuardContext["heartbeat"];
  listeners: Set<(e: StoreEvent) => void>;
  readonlyRepo: Repo;
  officialRepo: Repo;
  officialSw: SafeWriteV2;
  sandboxRepo: Repo;
  forceReadonly: boolean;
  recentWrites: RecentWrite[];
  undoMute: boolean;
  sandboxApi: Sandbox;
  recover: RecoverBatches;
  gapMemory: Record<string, { missing: number; sinceMs: number }>;
  lastDay: string | null;
  bgStarted: boolean;
  lastBackground: BackgroundTick | null;
  ops?: OpsApi;
  tickLock?: Promise<Result<BackgroundTick>>;
  watchCancel?: () => void;
  watchUnsub?: () => void;
  schedStop?: () => void;
}

export function emptyOptions(): Options {
  return { primaries: [], secondaries: [], cases: [], abbrs: [], people: [], primaryColors: {}, priorityColorKey: "" };
}

export function emptySnapshot(): Snapshot {
  const files: Partial<Record<FileKey, { key: FileKey; text: string | null; seq: number | null }>> = {};
  for (const key of Object.keys(FILES) as FileKey[]) files[key] = { key, text: null, seq: null };
  return { files, seq: {}, warnings: [] };
}

export function trimSlash(path: string): string {
  return path.endsWith("/") ? path.slice(0, -1) : path;
}

export async function refreshSandboxExists(rt: StoreRuntime): Promise<void> {
  try { rt.sandboxExists = (await rt.files.list(trimSlash(ROOTS.sandbox))).length > 0; }
  catch { rt.sandboxExists = false; }
}

export function emit(rt: StoreRuntime, event: StoreEvent): void {
  for (const fn of Array.from(rt.listeners)) {
    try { fn(event); } catch { /* 监听器异常不影响 store */ }
  }
}

export function rebuild(rt: StoreRuntime, snap: Snapshot): void {
  rt.snapshot = snap;
  const clock = rt.deps.clock;
  const tz = clock.deviceTimeZone();
  rt.projection = buildProjection(snap, {
    mine: new Set(rt.deps.mine),
    options: buildOptions(snap, rt.revision),
    revision: rt.revision,
    dayOf: (iso) => clock.formatLocal(iso, tz, "date"),
    today: clock.formatLocal(clock.now().toISOString(), tz, "date"),
    now: clock.now().toISOString(),
    deviceTimeZone: tz,
    fromLocal: (d, tm, z) => clock.fromLocal(d, tm, z),
    formatLocal: (iso, z, f) => clock.formatLocal(iso, z, f),
  });
}

async function loadSource(rt: StoreRuntime): Promise<boolean> {
  rt.recoverFailed = false;
  if (rt.kind === "sandbox") await recoverSandbox(rt);
  if (!await loadOnce(rt)) return false;
  if (rt.kind === "official-rw" && checkWrite(contextOf(rt)).ok) {
    const recovered = await recoverOfficial(rt, false);
    if ((recovered.ok && recovered.value) || (!recovered.ok && !rt.recoverFailed)) return loadOnce(rt);
  }
  return true;
}

export async function loadOnce(rt: StoreRuntime): Promise<boolean> {
  try {
    const res = await repoOf(rt).load();
    if (res.ok) {
      rt.revision += 1;
      rebuild(rt, res.value);
      if (!rt.recoverFailed) rt.reason = undefined;
      await refreshPluginCache(rt);
      return true;
    }
    if (!rt.recoverFailed) rt.reason = res.code;
    await refreshPluginCache(rt);
    return false;
  } catch (thrown) {
    if (!rt.recoverFailed) rt.reason = toRepoCode(thrown);
    return false;
  }
}

export function eventSeq(rt: StoreRuntime): number {
  return rt.snapshot?.seq.pending ?? 0;
}

export function sourceState(rt: StoreRuntime): SourceState {
  let writable = false;
  if (!rt.forceReadonly) {
    try { writable = canWriteSource(rt); } catch { writable = false; }
  }
  const st: SourceState = { kind: rt.kind, root: rootOf(rt.kind), writable, sandboxExists: rt.sandboxExists };
  if (rt.forceReadonly) st.forceReadonly = true;
  if (rt.reason !== undefined) st.reason = rt.reason;
  return st;
}

function isStoreError(value: unknown): value is StoreError {
  if (typeof value !== "object" || value === null) return false;
  const rec = value as Record<string, unknown>;
  if (typeof rec["code"] !== "string") return false;
  if (rec["code"] === "need_restore_status") return rec["field"] === "status" && Array.isArray(rec["choices"]);
  return true;
}

function isApplyFailure(value: unknown): value is { ok: false; error: StoreError } {
  if (typeof value !== "object" || value === null) return false;
  const rec = value as Record<string, unknown>;
  return rec["ok"] === false && isStoreError(rec["error"]);
}

export async function applyOp(rt: StoreRuntime, op: Op): Promise<ApplyResult> {
  try {
    if (rt.recoverFailed) return { ok: false, error: asStoreError(rt.reason ?? "io_failed") };
    if (rt.deps.isMobile && isMobileEnqueueOp(op)) {
      await refreshPluginCache(rt);
      if (rt.enabledPlugins?.includes(INTERNAL_EDITION_ID)) {
        return { ok: false, error: { code: "old_plugin_active" } };
      }
      if (!rt.ops) return { ok: false, error: { code: "ops_unavailable" } };
      return await rt.ops.enqueueMobile(rt, op);
    }
    if (rt.forceReadonly) return { ok: false, error: { code: "needs_repair" } };
    await refreshPluginCache(rt);
    let guard: ReturnType<typeof checkWrite>;
    try { guard = checkWrite(contextOf(rt)); }
    catch (thrown) { return { ok: false, error: asStoreError(toRepoCode(thrown)) }; }
    if (!guard.ok) return { ok: false, error: asStoreError(guard.code) };
    if (op.expectRevision !== rt.revision) return { ok: false, error: { code: "seq_conflict" } };
    if (!rt.ops) return { ok: false, error: { code: "ops_unavailable" } };
    return await rt.ops.applyItemOp(rt, op);
  } catch (thrown) {
    if (isApplyFailure(thrown)) return thrown;
    if (isStoreError(thrown)) return { ok: false, error: thrown };
    return { ok: false, error: asStoreError(toRepoCode(thrown)) };
  }
}

export async function setSourceOp(rt: StoreRuntime, next: SourceKindInput): Promise<Result<{ revision: number }>> {
  try {
    const mapped = mapSourceKind(next);
    if (mapped === "sandbox") {
      await refreshSandboxExists(rt);
      if (!rt.sandboxExists) return { ok: false, error: { code: "sandbox_missing" } };
    }
    rt.kind = mapped;
    const ok = await loadSource(rt);
    if (!ok) return { ok: false, error: asStoreError(rt.reason ?? "io_failed") };
    await loadRecentWrites(rt);
    applyInspectGate(rt);
    emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: [], reason: "source" });
    if (rt.forceReadonly) emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: [], reason: "inspect" });
    return { ok: true, value: { revision: rt.revision } };
  } catch (thrown) {
    return { ok: false, error: asStoreError(toRepoCode(thrown)) };
  }
}

export async function createSandboxOp(rt: StoreRuntime, options?: { rebuild?: boolean }): Promise<SandboxResult> {
  try {
    const res = await rt.sandboxApi.create(options);
    if (!res.ok) return res;
    rt.sandboxExists = true;
    rt.kind = "sandbox";
    await recoverSandbox(rt);
    await loadOnce(rt);
    emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: [], reason: "source" });
    return res;
  } catch (thrown) {
    return { ok: false, error: asStoreError(toRepoCode(thrown)) };
  }
}

export async function reloadOp(rt: StoreRuntime): Promise<Result<{ revision: number }>> {
  try {
    const ok = await loadOnce(rt);
    if (!ok) return { ok: false, error: asStoreError(rt.reason ?? "io_failed") };
    await loadRecentWrites(rt);
    applyInspectGate(rt);
    emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: [], reason: "load" });
    if (rt.forceReadonly) emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: [], reason: "inspect" });
    return { ok: true, value: { revision: rt.revision } };
  } catch (thrown) {
    return { ok: false, error: asStoreError(toRepoCode(thrown)) };
  }
}

export function queryOp(rt: StoreRuntime, spec: QuerySpec): QueryResult {
  const result = rt.projection.query(spec);
  if (result.view === "catalog") {
    const catalog: CatalogResult = result;
    if (sourceState(rt).writable) return catalog;
    const rows = catalog.rows.map((row) => ({ ...row, writable: false, deletable: false }));
    return { ...catalog, rows };
  }
  return result;
}

export function subscribeOp(rt: StoreRuntime, listener: (e: StoreEvent) => void): () => void {
  rt.listeners.add(listener);
  return () => { rt.listeners.delete(listener); };
}

export function bindStore(rt: StoreRuntime): Omit<Store, "leaseState" | "claimWriter" | "inspectData" | "repairData" | "upgradeData" | "startBackground" | "stopBackground" | "tickBackground" | "discardPluginQueue" | "lastBackgroundResult" | "pendingWrites" | "recentWrites" | "undoWrite"> {
  return {
    query: ((spec: QuerySpec) => queryOp(rt, spec)) as Store["query"],
    apply: (op) => applyOp(rt, op),
    subscribe: (listener) => subscribeOp(rt, listener),
    source: () => sourceState(rt),
    setSource: (kind) => setSourceOp(rt, kind),
    createSandbox: (options) => createSandboxOp(rt, options),
    reload: () => reloadOp(rt),
    exportExcel: () => rt.ops ? rt.ops.exportExcel(rt) : Promise.resolve({ ok: false, error: { code: "ops_unavailable" as const } }),
    excelTemplate: () => rt.ops ? rt.ops.excelTemplate(rt) : Promise.resolve({ ok: false, error: { code: "ops_unavailable" as const } }),
    previewImport: (bytes) => rt.ops ? rt.ops.previewImport(rt, bytes) : Promise.resolve({ ok: false, error: { code: "ops_unavailable" as const } }),
  };
}

export function newRuntime(deps: StoreDeps, reason?: ErrorCode): StoreRuntime {
  const files = deps.files;
  const sandboxSw = deps.safeWrite === undefined
    ? createSafeWriteV2(files, { readSeq: readSeqOf, ...SANDBOX_DIRS })
    : deps.safeWrite;
  const officialSw = createSafeWriteV2(files, { readSeq: readSeqOf, ...OFFICIAL_DIRS, keepBackups: 0 });
  const clock = deps.clock;
  const readonlyRepo = createRepo({ files, root: ROOTS.readonly, writable: false, safeWrite: null, clock });
  const officialRepo = createRepo({ files, root: ROOTS.readonly, writable: true, safeWrite: officialSw, clock });
  const sandboxRepo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: sandboxSw, clock });
  return {
    deps, files,
    kind: mapSourceKind(deps.initialSource),
    revision: 0,
    snapshot: null,
    projection: buildProjection(emptySnapshot(), {
      mine: new Set(deps.mine),
      options: emptyOptions(),
      revision: 0,
      dayOf: (iso) => clock.formatLocal(iso, clock.deviceTimeZone(), "date"),
      today: clock.formatLocal(clock.now().toISOString(), clock.deviceTimeZone(), "date"),
      now: clock.now().toISOString(),
      deviceTimeZone: clock.deviceTimeZone(),
      fromLocal: (d, tm, z) => clock.fromLocal(d, tm, z),
      formatLocal: (iso, z, f) => clock.formatLocal(iso, z, f),
    }),
    reason,
    recoverFailed: false,
    sandboxExists: false,
    enabledPlugins: null,
    heartbeat: null,
    listeners: new Set(),
    readonlyRepo,
    officialRepo,
    officialSw,
    sandboxRepo,
    forceReadonly: false,
    recentWrites: [],
    undoMute: false,
    sandboxApi: createSandboxFactory({ repo: sandboxRepo }),
    recover: deps.recover ?? recoverBatches,
    gapMemory: {},
    lastDay: null,
    bgStarted: false,
    lastBackground: null,
  };
}

export async function bootRuntime(deps: StoreDeps): Promise<StoreRuntime> {
  const rt = newRuntime(deps);
  await refreshSandboxExists(rt);
  await loadSource(rt);
  await loadRecentWrites(rt);
  return rt;
}
