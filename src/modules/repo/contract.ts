/** Repo 是唯一文件入口；load/list/read 均只读，绝不 mkdir/迁移/修选项/刷队列。 */
import type { FileKey, FilesTable } from "./impl/files";
export type { FileKey, FileDescriptor, FilesTable } from "./impl/files";
export interface Field { id: string; name: string; type: string; [key: string]: unknown }
export interface TableFile { seq: number; fields: readonly Field[]; records: readonly DiskRecord[]; [key: string]: unknown }
export interface DiskRecord { record_id: string; [key: string]: unknown }
export type RevisionVector = Readonly<Partial<Record<FileKey, number | null>>>;
export interface LoadedFile { key: FileKey; text: string | null; seq: number | null }
export interface Snapshot {
  files: Readonly<Partial<Record<FileKey, LoadedFile>>>;
  seq: RevisionVector; warnings: readonly { code: "missing_file" | "parse_failed"; key: FileKey }[];
}
export type RepoResult<T> = { ok: true; value: T; warnings?: readonly import("../safe-write/contract").BatchWarning[] } | { ok: false; code: "seq_conflict" | "io_failed" | "parse_failed" | "read_only_source" | "safe_write_unavailable" | "sandbox_exists" };
export interface BatchEntry { key: FileKey; expectSeq: number | null; text: string }
export interface Batch {
  actionId: string;
  entries: readonly BatchEntry[];
  /** Exact v1 queue receipt committed atomically with its target table. */
  queueDone?: { table: "pending" | "daily" | "routine"; seq: number; text: string };
  /** 一行 journal intent；同事务持久化，禁止已改表却悄悄丢日志。 */
  journal: { day: string; line: string; /** true：line 为该日 journal 的整文件内容（含空），覆盖而非追加 */ replace?: boolean };
  /**
   * 0.0.2（a-002-10）：彻底删除归档。repo 在锁内读现有 .jsonl（缺=空），expectSeq = readSeqOf(现有)，
   * 每行补 seq = 上一行 seq + 1，现有内容 + 新行拼整文件，作为同一 tx.batch 的普通 entry（整批回滚）。
   * 路径由 repo 定：沙盒 = SANDBOX_DIRS.trashDir + "/bigcase-purged-<day>.jsonl"；只认 target "purged"。
   */
  appends?: readonly (
    | { target: "purged"; day: string; rows: readonly Record<string, unknown>[] }
    | { target: "people_archive"; stamp: string; files: readonly { name: string; text: string }[] }
    | { target: "orders_receipts"; day: string; rows: readonly Record<string, unknown>[] }
  )[];
}
/** Resolve a purge destination under the same transaction that writes the archive. */
export type ResolvePurgedPath = (day: string) => Promise<RepoResult<string>>;
export type BuildBatch = (locked: Snapshot, resolvePurgedPath: ResolvePurgedPath) => RepoResult<Batch> | Promise<RepoResult<Batch>>;
export interface Repo {
  load(): Promise<RepoResult<Snapshot>>;
  /** 锁内重读 seq，编号回调也在此锁内。冲突直接返回，不排队。 */
  commit(build: BuildBatch): Promise<RepoResult<Snapshot>>;
  /** 沙盒复制专用；不修改源；拒绝绝对路径、..、符号链接及根外路径。 */
  createSandbox(options?: { rebuild?: boolean }): Promise<RepoResult<{ root: string; copied: number; archivedRoot?: string }> | { ok: false; code: "sandbox_exists" }>;
}
export { FILES, ROOTS, SANDBOX_DIRS, OFFICIAL_DIRS, sandboxArchiveOf } from "./impl/files";
/** 0.0.2（a-002-10）：彻底删除归档文件的库相对路径（沙盒在 SANDBOX_DIRS.trashDir 下）；day = YYYYMMDD。 */
export type PurgedPathOf = (root: string, day: string) => string;
export { purgedPathOf } from "./impl/files";
import type { FilePort, SafeWriteV2 } from "../safe-write/contract";
import type { TimezonePort } from "../timezone/contract";
/** clock 可选（02b 追加）：沙盒归档时间戳只经 timezone 模块出 +08:00；缺省用 createTimezone()。 */
export interface RepoDeps { files: FilePort; root: string; writable: boolean; safeWrite: SafeWriteV2 | null; clock?: TimezonePort }
export { readText as readOptionalText } from "./impl/load";
export { createRepo } from "./impl/create-repo";
/** v2 追加：注入 safe-write 的 readSeq——JSON 顶层 "seq"（≥1 整数），.jsonl 取末行 "seq"，读不出 → null。 */
export { readSeqOf } from "./impl/read-seq";
/** v2 追加：把 safe-write 抛出的 `{code}` / Error 转成 repo 错误码（未知码、Error → io_failed）。 */
export { toRepoCode } from "./impl/read-seq";
