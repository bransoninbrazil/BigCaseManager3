import type {
  Options,
  RoutineActInput,
  RoutineActRow,
  RoutineGroupRow,
} from "../../modules/store/contract";
import type { TodayWrite } from "../today/today-port";

/** 0.0.5 例行页端口：形状直接取自 A 的 data-api-005（RoutineResult）。 */
export type RoutineCycle = RoutineActInput["rule"];
export type ZonePref = RoutineActInput["tz"];
export type RoutineActVM = RoutineActRow;
export type RoutineGroupVM = RoutineGroupRow;
export interface RoutineVM {
  groups: readonly RoutineGroupVM[];
  counts: { visible: number; groups: number; acts: number };
  options: Options;
  revision: number;
  /** false = 数据层例行查询尚未实现（抛错）或不可用。 */
  ready: boolean;
}
export type RoutineActDraft = RoutineActInput;
export interface RoutineGroupDraft {
  name: string;
  primary: string;
  secondary: string;
  note: string | null;
}
export interface RoutinePort {
  load(primary: string | null): RoutineVM;
  subscribe(listener: () => void): () => void;
  createGroup(group: RoutineGroupDraft, acts: readonly RoutineActDraft[]): Promise<TodayWrite>;
  /** 成功带 undo（用 previous.routine 回写）。 */
  updateGroup(recordId: string, patch: Partial<RoutineGroupDraft>): Promise<TodayWrite>;
  /** 进回收站；成功带 undo（trash.restore）。 */
  deleteGroup(recordId: string): Promise<TodayWrite>;
  /** beforeRecordId null = 末尾；undoBefore 为移动前的后邻（null = 原在末尾），给了才带 undo。 */
  reorderGroup(recordId: string, beforeRecordId: string | null, undoBefore?: string | null): Promise<TodayWrite>;
  createAct(recordId: string, act: RoutineActDraft, beforeActId: string | null): Promise<TodayWrite>;
  /** 成功带 undo（用 previous.act.input 回写）。 */
  updateAct(recordId: string, actId: string, patch: Partial<RoutineActDraft>): Promise<TodayWrite>;
  /** 进回收站；成功带 undo。 */
  deleteAct(recordId: string, actId: string): Promise<TodayWrite>;
  reorderAct(recordId: string, actId: string, beforeActId: string | null, undoBefore?: string | null): Promise<TodayWrite>;
}
