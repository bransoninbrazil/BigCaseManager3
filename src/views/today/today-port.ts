import type { DoneDay, ItemRow, MoveTarget, Options } from "../../modules/store/contract";
import type { TodayBucket, TodayFilter } from "./today-layout";

export interface TodayGroupVM { key: string; primary: string; secondary: string; colorKey: string; rows: readonly ItemRow[] }
export interface TodayCardVM { bucket: TodayBucket; count: number; groups: readonly TodayGroupVM[] }
/** 无完成时间预期的未完事项（产品「全部」区），不进四张卡。 */
export interface TodayUndatedVM { groups: readonly TodayGroupVM[]; count: number }
export interface TodayFixedVM {
  rowId: string;
  kind: "routine" | "daily";
  recordId: string;
  actId: string | null;
  title: string;
  primary: string;
  secondary: string;
  colorKey: string;
  owners: readonly string[];
  time: string | null;
  zone: string | null;
  mark: "done" | null;
}
export interface TodayVM {
  day: string;
  cards: readonly TodayCardVM[];
  undated: TodayUndatedVM;
  /** 底部例行·日常：今天未打卡、未跳过（mark 恒为 null）。 */
  fixed: readonly TodayFixedVM[];
  /** 今天已打卡的例行·日常（mark 为 "done"），显示在已完成区。 */
  fixedDone: readonly TodayFixedVM[];
  /** 已完成的事项，按完成日分组。 */
  done: readonly DoneDay[];
  counts: { visible: number; who: { mine: number; others: number; all: number }; undated: number; fixed: number; done: number; botsHidden: number };
  options: Options;
  revision: number;
}
/** 写入结果：失败只带界面要显示的中文文案（由适配层用 errorText 换好），不暴露错误码。 */
export type TodayWrite = { ok: true; undo?: () => Promise<TodayWrite> } | { ok: false; message: string };
export interface FixedRef { kind: "routine" | "daily"; recordId: string; actId: string | null }
export interface TodayPort {
  load(filter: TodayFilter): TodayVM;
  subscribe(listener: () => void): () => void;
  checkToday(ref: FixedRef): Promise<TodayWrite>;
  skipToday(ref: FixedRef): Promise<TodayWrite>;
  reschedule(recordId: string, to: Exclude<TodayBucket, "overdue">, move?: MoveTarget): Promise<TodayWrite>;
  regroup(recordId: string, to: MoveTarget): Promise<TodayWrite>;
  /** 已完成区里例行·日常圆点：撤销今天的打卡。 */
  uncheckToday(ref: FixedRef): Promise<TodayWrite>;
  /** 事项圆点完成；成功可带 undo（撤销完成）。 */
  completeItem(recordId: string): Promise<TodayWrite>;
  /** 已完成列表里圆点撤销完成。 */
  uncompleteItem(recordId: string): Promise<TodayWrite>;
}
