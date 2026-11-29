import type {
  DailyGroupRow,
  DailyInput,
  DailyPageSpec,
  DailyRow,
  Options,
} from "../../modules/store/contract";
import type { TodayWrite } from "../today/today-port";

/** 0.0.5 日常页端口：形状直接取自 A 的 data-api-005（DailyPageResult）。 */
export type DailyStatus = NonNullable<DailyRow["status"]>;
export type DailyStatusFilter = DailyPageSpec["status"];
export type DailyRowVM = DailyRow;
export type DailyGroupVM = DailyGroupRow;
export interface DailyVM {
  /** 「未挂大事项」恒在最后。 */
  groups: readonly DailyGroupVM[];
  counts: { visible: number; groups: number; open: number; done: number };
  options: Options;
  revision: number;
  /** false = 数据层日常查询尚未实现（抛错）或不可用。 */
  ready: boolean;
}
export type DailyDraft = DailyInput;
export interface DailyPort {
  load(primary: string | null, status: DailyStatusFilter): DailyVM;
  subscribe(listener: () => void): () => void;
  create(draft: DailyDraft): Promise<TodayWrite>;
  /** 成功带 undo（用 previous.daily 回写）。patch.caseId 改挂并追加末尾。 */
  update(recordId: string, patch: Partial<DailyDraft>): Promise<TodayWrite>;
  /** 进回收站；成功带 undo（trash.restore）。 */
  remove(recordId: string): Promise<TodayWrite>;
  /** 同组内；beforeRecordId null = 末尾；undoBefore 为移动前的后邻。 */
  reorder(recordId: string, beforeRecordId: string | null, undoBefore?: string | null): Promise<TodayWrite>;
  /** 改挂到别的大事项；beforeRecordId 省略/null = 追加到目标组末尾。undo 回原组（undoBefore 为原后邻）。 */
  move(
    recordId: string,
    to: { caseId: string; itemNumber?: string | null; beforeRecordId?: string | null },
    undoBefore?: string | null,
  ): Promise<TodayWrite>;
  /** 已挂组排序（未挂组恒在最后，不参与）。beforeCaseId null = 已挂组末尾。 */
  reorderGroup(caseId: string, beforeCaseId: string | null, undoBefore?: string | null): Promise<TodayWrite>;
  /** 整组删除（只删日常，不删大事项）；caseId null = 未挂组。界面先确认；成功带 undo。 */
  removeGroup(caseId: string | null): Promise<TodayWrite>;
}
