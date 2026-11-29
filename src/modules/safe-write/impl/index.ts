export type { FilePort, ErrorCode, WriteWarning, WriteAtomicResult, WriteAtomicOptions, BatchOp, BatchOptions, Journal, JournalOptions, LockHandle } from "./types";
export { SafeWriteError } from "./errors";
export { writeAtomic } from "./write-atomic";
export { commitBatch } from "./commit-batch";
export { createJournal } from "./journal";
export { readText, listPaths, readOnly } from "./read";
export { isMissing, withLockFile, claimDirectoryLock } from "./lock";

export type { BatchManifest, ManifestItem, ManifestItemKind, ManifestItemStatus, ManifestPaths } from "./manifest";
export type { RecoverOptions, RecoverResult } from "./recover";
export { recoverBatches } from "./recover";

export { createSafeWriteV2 } from "./create-safe-write";
export type { SafeWriteDirs } from "./create-safe-write";
export type {
  BatchResult,
  ReadSeq,
  SafeWriteV2,
  SafeWriteV2ErrorCode,
  SafeWriteV2Fault,
  SafeWriteV2FaultCode,
  SafeWriteV2Warning,
  TransactionPort,
} from "./tx-contract";
export { memorySafeWriteV2 } from "./memory-safe-write";
export type { MemorySafeWriteFaults, MemorySafeWriteOptions, MemorySafeWriteStep } from "./memory-safe-write";
