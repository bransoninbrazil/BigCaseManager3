import type { Op, ApplyResult } from "../store/contract";
import type { DiskRecord, Snapshot, Batch, RepoResult } from "../repo/contract";
export interface IdPort { createId(): string }
export interface ItemOps { apply(op: Op): Promise<ApplyResult> }
/** 唯一编号实现，排单也调用这里；必须持有 repo 锁，扫描包括已删记录在内的全表。 */
export type AllocateNumber = (lockedRecords: readonly DiskRecord[], categoryCode: string, parentNumber: string | null) => string;
export type PlanOperation = (op: Op, locked: Snapshot) => RepoResult<Batch>;
export { allocateNumber } from "./impl/number";
export type { ItemOpsDeps } from "./impl/create-item-ops";
export { createItemOps } from "./impl/create-item-ops";
/** 0.0.2 纯函数（a-002-01）：按跟进节奏推下一环节日期；fromDay = 完成日 YYYY-MM-DD（+08:00）。 */
export type RhythmNext = { kind: "end" } | { kind: "date"; due: string } | { kind: "unknown" };
export type NextDueByRhythm = (rhythm: string | null, fromDay: string, prevDue: string | null) => RhythmNext;
export { nextDueByRhythm } from "./impl/rhythm";
/** 0.0.2 纯函数（a-002-02）：case-order ids 重排；current 先补齐（不在 current 的 fallbackIds 按其顺序追加；不删已不存在的 id），再把 caseId 放到 beforeCaseId 前（null = 末尾）。 */
export type ReorderIds = (current: readonly string[], fallbackIds: readonly string[], caseId: string, beforeCaseId: string | null) => string[];
export { reorderIds } from "./impl/order";

export { buildExcelExport } from "./impl/export-excel";
export { buildImportPreview } from "./impl/preview-import";

export { planOperation, planOnDraft } from "./impl/plan";
export { Draft, type PlanOutcome } from "./impl/plan-shared";
