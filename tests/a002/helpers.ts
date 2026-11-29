/** 0.0.2 A 失败测试共用：锁内快照 + 纯计划函数 + 投影快照（夹具 bc.ts，假名、固定日期）。 */
import type { Batch, DiskRecord, FileKey, LoadedFile, Snapshot } from "../../src/modules/repo/contract";
import type { ProjectionContext } from "../../src/modules/projection/contract";
import type { Options, QueryResult, QuerySpec } from "../../src/modules/store/contract";
import { buildProjection } from "../../src/modules/projection/contract";
import { createRepo, FILES, readSeqOf, ROOTS } from "../../src/modules/repo/contract";
import { memoryFiles, memorySafeWriteV2 } from "../../src/modules/safe-write/testing";
import type { FilePort } from "../../src/modules/safe-write/contract";
import { createTimezone } from "../../src/modules/timezone/contract";
import { bcFiles, MINE, NOW_ISO, ROOT, SANDBOX } from "../fixtures/bc";

export const clock = createTimezone({ now: () => new Date(NOW_ISO), deviceTimeZone: "America/Sao_Paulo" });
export const PENDING_PATH = `${SANDBOX}/tables/GBOT多维表格-未完事项管理清单.json`;
export const idsFrom = () => { let n = 0; return { createId: () => `recNew${++n}` }; };

/** 沙盒夹具 → 内存 FilePort + 真 repo（memorySafeWriteV2）。patch(files) 可改夹具。 */
export async function world(patch?: (files: Record<string, string>) => void) {
  const raw = bcFiles(SANDBOX);
  patch?.(raw);
  const files: FilePort = memoryFiles(raw);
  const repo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: memorySafeWriteV2(files, { readSeq: readSeqOf }), clock });
  const snap = await repo.load();
  if (!snap.ok) throw new Error("夹具读不出");
  return { files, repo, snap: snap.value };
}
/** 计划结果（item-ops/a002-fixtures.ts 的 plan 返回）。 */
type Outcome = { ok: false; error: { code: string; field?: string } } | { ok: true; batch: Batch | null; extras: Record<string, unknown> };
export const okBatch = (r: Outcome): Batch => { if (!r.ok || r.batch === null) throw new Error(`应成功写入：${JSON.stringify(r)}`); return r.batch; };
export const codeOf = (r: Outcome): string => (r.ok ? "ok" : r.error.code);
export const fieldOf = (r: Outcome): string | undefined => (r.ok ? undefined : r.error.field);
export const extrasOf = (r: Outcome): Record<string, unknown> => { if (!r.ok) throw new Error(`应成功：${JSON.stringify(r)}`); return r.extras; };
export const textOf = (b: Batch, key: FileKey) => { const e = b.entries.find((x) => x.key === key); if (!e) throw new Error(`batch 没有 ${key}`); return JSON.parse(e.text); };
export const hasKey = (b: Batch, key: FileKey) => b.entries.some((x) => x.key === key);
export const recsOf = (b: Batch) => textOf(b, "pending").records as (DiskRecord & Record<string, unknown>)[];
export const recOf = (b: Batch, id: string) => { const r = recsOf(b).find((x) => x.record_id === id); if (!r) throw new Error(`没有记录 ${id}`); return r; };
export const journalOf = (b: Batch) => JSON.parse(b.journal.line) as Record<string, unknown>;

const EMPTY_OPTIONS: Options = { primaries: [], secondaries: [], cases: [], abbrs: [], people: [], primaryColors: {}, priorityColorKey: "" };
/** 投影用快照：键是 ROOT 下相对路径；patch 可改夹具。 */
export function projSnap(patch?: (files: Record<string, string>) => void): Snapshot {
  const files = bcFiles(ROOT);
  patch?.(files);
  const loaded: Partial<Record<FileKey, LoadedFile>> = {};
  for (const key of Object.keys(FILES) as FileKey[]) loaded[key] = { key, text: files[`${ROOT}/${FILES[key].relative}`] ?? null, seq: null };
  return { files: loaded, seq: {}, warnings: [] };
}
export function query(snap: Snapshot, spec: QuerySpec, extra?: Partial<ProjectionContext>): QueryResult {
  const tz = "America/Sao_Paulo";
  const ctx: ProjectionContext = { mine: new Set<string>(MINE), options: EMPTY_OPTIONS, revision: 1, dayOf: (iso) => clock.formatLocal(iso, tz, "date"), today: clock.formatLocal(clock.now().toISOString(), tz, "date"), now: clock.now().toISOString(), deviceTimeZone: tz, fromLocal: (d, tm, z) => clock.fromLocal(d, tm, z), formatLocal: (iso, z, f) => clock.formatLocal(iso, z, f), ...extra };
  return (buildProjection(snap, ctx).query as (s: QuerySpec) => QueryResult)(spec);
}
/** 改夹具里未完事项表的记录（按 record_id 合并字段；id 不在则追加）。 */
export function editRecords(files: Record<string, string>, root: string, edits: Record<string, Record<string, unknown> | null>, add: (Record<string, unknown> & { record_id: string })[] = []): void {
  const p = `${root}/tables/GBOT多维表格-未完事项管理清单.json`;
  const doc = JSON.parse(files[p]!) as { records: (Record<string, unknown> & { record_id: string })[] };
  doc.records = doc.records.flatMap((r) => { const e = edits[r.record_id]; return e === null ? [] : [e ? { ...r, ...e } : r]; });
  doc.records.push(...add);
  files[p] = JSON.stringify(doc, null, 2);
}
