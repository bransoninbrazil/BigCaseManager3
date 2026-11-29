/** 按需块内部 API（主包只引用类型，不静态导入 bundle）。 */
import type {
  ApplyResult, BackgroundTick, CheckReport, ExcelFile, ImportPreview, Op, PendingWrites,
  PendingWritesFilter, Result,
} from "../contract";
import type { StoreRuntime } from "./source";

export interface OpsApi {
  applyItemOp(rt: StoreRuntime, op: Op): Promise<ApplyResult>;
  enqueueMobile(rt: StoreRuntime, op: Op): Promise<ApplyResult>;
  exportExcel(rt: StoreRuntime): Promise<Result<ExcelFile>>;
  excelTemplate(rt: StoreRuntime): Promise<Result<ExcelFile>>;
  previewImport(rt: StoreRuntime, bytes: Uint8Array): Promise<Result<ImportPreview>>;
  tickBackground(rt: StoreRuntime): Promise<Result<BackgroundTick>>;
  inspectData(rt: StoreRuntime): CheckReport;
  repairData(rt: StoreRuntime, expectRevision: number): Promise<ApplyResult>;
  upgradeData(rt: StoreRuntime, expectRevision: number): Promise<ApplyResult>;
  discardPluginQueue(rt: StoreRuntime, tableOrId: string, file?: string): Promise<Result<{ moved: string }>>;
  pendingWrites(rt: StoreRuntime, filter?: PendingWritesFilter): Promise<PendingWrites>;
}
