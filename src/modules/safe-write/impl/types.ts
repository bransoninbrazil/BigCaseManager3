// 审合时改（A）：FilePort 以 safe-write/contract.ts 为准（多 isSymlink），不再重复定义；impl 对 contract 只 import type。
import type { FilePort } from "../contract";
export type { FilePort };

export type ErrorCode =
  | "missing_rename"
  | "tmp_write_failed"
  | "backup_failed"
  | "rename_failed"
  | "readback_mismatch"
  | "rollback_failed"
  | "batch_failed"
  | "journal_mismatch"
  | "not_found"
  | "invalid";

export interface WriteWarning {
  code: ErrorCode;
  message: string;
}

export interface WriteAtomicResult {
  seq: number;
  warnings: WriteWarning[];
}

export interface WriteAtomicOptions {
  seq?: number;
  keepBackups?: number;
  trashDir?: string;
}

export type BatchOp =
  | { path: string; data: string }
  | { path: string; remove: true };

export interface BatchOptions {
  seq?: number;
  keepBackups?: number;
  trashDir?: string;
  manifestDir?: string;
  lockDir?: string;
  onAfterItem?(index: number): void | Promise<void>;
  onBeforeManifestDone?(): void | Promise<void>;
}

export interface JournalOptions {
  dir: string;
  /** 无 append 兜底路径的旧文件去处；不传为 _trash。 */
  trashDir?: string;
}

export interface Journal {
  append(day: string, record: unknown): Promise<void>;
  read(day: string): Promise<unknown[]>;
}

export interface LockHandle {
  release(): Promise<void>;
}
