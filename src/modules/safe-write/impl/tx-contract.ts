// 审合时改（A）：事务类型以 safe-write/contract.ts 为准，这里只做 type 转出，去掉照桩抄的重复定义。
export type {
  BatchResult,
  ExclusiveClaim,
  FilePort,
  FileStat,
  ReadSeq,
  SafeWriteV2,
  SafeWriteV2ErrorCode,
  SafeWriteV2Fault,
  SafeWriteV2FaultCode,
  SafeWriteV2Warning,
  TransactionPort,
} from "../contract";
