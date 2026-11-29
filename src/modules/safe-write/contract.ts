/** safe-write v2 契约（以本文件为准）。实现：开发模块管理员 cursor/bcm2-safewrite-v2@6803273，合入 impl/，impl 只 import type 本文件。 */
export interface ExclusiveClaim { release(): Promise<void> }
export interface FileStat { mtimeMs: number }
export interface FilePort {
  /** Stable local vault identity shared by separate adapter instances. */
  transactionLockScope?: string;
  /** 口径（我方统一，审合时改（A））：同 Obsidian DataAdapter.list——只列直接子项（文件+子目录），返回库相对完整路径、无尾斜杠；目录不存在 → []。 */
  list(folder: string): Promise<string[]>;
  read(filePath: string): Promise<string>;
  write(filePath: string, data: string): Promise<void>;
  mkdir(folder: string): Promise<void>;
  claimExclusive?(filePath: string): Promise<ExclusiveClaim>;
  rename?(fromPath: string, toPath: string): Promise<void>;
  remove?(filePath: string): Promise<void>;
  stat?(filePath: string): Promise<FileStat>;
  /** v2 追加：日志追加；没有时 v2 退回读+写。 */
  append?(filePath: string, text: string): Promise<void>;
  /** v2 追加：沙盒复制时不跟随符号链接。 */
  isSymlink?(filePath: string): Promise<boolean>;
}
export interface SafeWriteV2 {
  readonly version: 2;
  /** 必须非等待抢锁；忙则 conflict；禁止把插件 op 放队列。 */
  transaction<T>(lockKey: string, run: (tx: TransactionPort) => Promise<T>): Promise<T>;
}
export interface TransactionPort {
  read(path: string): Promise<string | null>;
  /** compare/全批预检 → tmp → old rename → new rename → 回读；失败可恢复全批；备份按 seq 留 N 份。 */
  batch(entries: readonly { path: string; expectSeq: number | null; text: string }[], journal: { path: string; line: string }): Promise<BatchOutcome>;
  /** 整目录 copy/rebuild 必须不覆盖源、不跟随 symlink；重建先移 _trash，失败保留旧数据。 */
  copyTreeExclusive(source: string, target: string, options: { rebuild: boolean; archiveTo: string }): Promise<number>;
}
export type SafeWriteError = "seq_conflict" | "io_failed" | "safe_write_unavailable";
/** 与管理员同名：抛出的不是 Error 子类，而是 `{ code, message? }` 普通对象。 */
export type SafeWriteV2ErrorCode = SafeWriteError | "sandbox_exists";
export type SafeWriteV2FaultCode = SafeWriteV2ErrorCode;
export interface SafeWriteV2Fault { code: SafeWriteV2FaultCode; message?: string }
/** 数据已写但日志追加失败：不抛，给 journal_failed。 */
export interface BatchWarning { code: "journal_failed" | (string & {}); message?: string }
export interface BatchOutcome { warnings: readonly BatchWarning[] }
/** 与管理员同名的别名（v2-contract.ts 18:4x 版）。 */
export type BatchResult = BatchOutcome;
export type SafeWriteV2Warning = BatchWarning;
/** 由数据层注入（repo 的 readSeqOf）；文件不存在时 v2 不调用它，当前 seq 直接当 null。 */
export type ReadSeq = (path: string, text: string) => number | null;
/** 目录选项（实现 c79278a 起支持）：不传为库根 `_sw` / `_sw/locks` / `_trash`；数据层传 `<沙盒>/_sw` 等。 */
export interface SafeWriteDirs {
  manifestDir?: string;
  lockDir?: string;
  trashDir?: string;
}
export interface SafeWriteV2Options extends SafeWriteDirs {
  readSeq: ReadSeq;
  /** 0：成功后 bak 进 trashDir，不留在数据文件旁（official-rw 用）。 */
  keepBackups?: number;
}
/** 判断 v2 抛出的普通对象。 */
export function isSafeWriteFault(e: unknown): e is SafeWriteV2Fault {
  return typeof e === "object" && e !== null && typeof (e as { code?: unknown }).code === "string";
}
/** 启动恢复：扫 dir 下 pending 清单整批回滚。与管理员同签名。 */
/** manifestDir 优先于位置参数 dir；lockDir 仅为同形而接受。 */
export interface RecoverOptions extends SafeWriteDirs { keepManifests?: number }
export interface RecoverResult { recovered: readonly number[]; skipped: readonly number[] }
export type RecoverBatches = (files: FilePort, dir: string, options?: RecoverOptions) => Promise<RecoverResult>;
/** 沙盒相对目录（拼在 ROOTS.sandboxHome 之后，见 repo SANDBOX_DIRS；不在 data/ 内），作为 manifestDir/lockDir/trashDir 传给实现。 */
export const SAFE_WRITE_MANIFEST_DIR = "_sw";
export const SAFE_WRITE_LOCK_DIR = "_sw/locks";
export const SAFE_WRITE_TRASH_DIR = "_trash";
/** 默认留 5 份备份（实现 keepBackups 默认值）。 */
export const SAFE_WRITE_KEEP_BACKUPS = 5;

import { createSafeWriteV2 as createSafeWriteV2Impl, recoverBatches as recoverBatchesImpl } from "./impl/index";
/** 正式实现。返回值已收窄为 SafeWriteV2（不再返回 null）。 */
export const createSafeWriteV2: (files: FilePort, options: SafeWriteV2Options) => SafeWriteV2 = createSafeWriteV2Impl;
export const recoverBatches: RecoverBatches = recoverBatchesImpl;
