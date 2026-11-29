import type { CaseRow, ItemRow, Options } from "../../modules/store/contract";
import type { FixedRef, TodayFixedVM, TodayWrite } from "../today/today-port";

export type CalendarWho = "mine" | "others" | "all";
export type CalendarEntrySource = "item" | "temp" | "case" | "daily";
/** 格内一条：事项 / 临时追加 / 有日期的大事项 / 日常（只落在计划完成日）。标题不带编号。 */
export interface CalendarEntryVM {
  /** 格内唯一键。 */
  key: string;
  source: CalendarEntrySource;
  /** 事项、日常 = recordId；大事项 = caseId。 */
  recordId: string;
  title: string;
  colorKey: string;
  /** 存盘原值：YYYY-MM-DD 或带时刻的 ISO。 */
  due: string;
  /** 数据层给的设备时区时刻。 */
  time?: string | null;
  done: boolean;
  /** 可拖到某天改期（含大事项、日常）。 */
  draggable: boolean;
}
/** 格子右上角青绿圆点与悬停卡：当天发生的例行动作（动作级）。 */
export interface CalendarRoutineVM {
  rowId: string;
  recordId: string;
  actId: string | null;
  title: string;
  /** 周期规则中文，数据层给（可换行）。 */
  rule: string;
  time: string | null;
  zone: string | null;
  startDay: string | null;
  owners: readonly string[];
  /** 动作时区当地发生日（A 0.0.5）。 */
  localDay?: string | null;
}
export interface CalendarDayVM { day: string; entries: readonly CalendarEntryVM[]; routines: readonly CalendarRoutineVM[] }
export interface CalendarQuery { from: string; to: string; who: CalendarWho; mode?: "month" | "week"; anchor?: string }
export interface CalendarRangeVM {
  from: string;
  to: string;
  /** 只含有内容的日子；缺的日子当空格。 */
  days: readonly CalendarDayVM[];
  options: Options;
  revision: number;
  /** false = 数据层日历接口还没接上（界面提示，不报错）。 */
  ready: boolean;
}
/** 当天列表下区一行：例行按动作展开、同组多个动作同一天分别一行；日常未完成/取消前每天都在。 */
export interface CalendarFixedVM extends TodayFixedVM { rule: string; startDay: string | null; checkable?: boolean; localDay?: string | null }
export interface CalendarDayListVM {
  day: string;
  open: { items: readonly ItemRow[]; fixed: readonly CalendarFixedVM[]; cases?: readonly CaseRow[] };
  done: { items: readonly ItemRow[]; fixed: readonly CalendarFixedVM[]; cases?: readonly CaseRow[] };
  /** 上区 items+cases 的计数，不含 fixed。 */
  counts?: { open: number; done: number };
  nextTime?: string | null;
}
export interface CalendarMoveRef { source: CalendarEntrySource; recordId: string; due: string | null }
export interface CalendarPort {
  load(q: CalendarQuery): CalendarRangeVM;
  loadDay(day: string, who: CalendarWho): CalendarDayListVM;
  subscribe(listener: () => void): () => void;
  /** 拖到某天：可改到过去；原有时刻保留（设备时区），无时刻只写日期。成功带 undo。 */
  moveToDay(ref: CalendarMoveRef, day: string): Promise<TodayWrite>;
  /** 例行·日常只完成今天（非今天界面置灰，不调）。 */
  checkToday(ref: FixedRef): Promise<TodayWrite>;
  skipToday(ref: FixedRef): Promise<TodayWrite>;
  uncheckToday(ref: FixedRef): Promise<TodayWrite>;
  completeItem(recordId: string): Promise<TodayWrite>;
  uncompleteItem(recordId: string): Promise<TodayWrite>;
  /** 垃圾桶：事项进回收站。 */
  deleteItem(recordId: string): Promise<TodayWrite>;
}
