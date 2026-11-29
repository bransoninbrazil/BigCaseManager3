/** day-marks.json 的标记与纯函数。路径仍是 repo FILES.dayMarks，不另起文件。 */
export type DayMarkKind = "done" | "skip";
export type DayMarkTable = "pending" | "routine" | "daily";
export interface DayMark {
  kind: DayMarkKind;
  table: DayMarkTable;
  recordId: string;
  actId: string | null;
  time: string | null;
  date: string;
  at: string;
  prev: Readonly<Record<string, unknown>>;
}
export interface DayMarksDoc {
  schema: "bigcase-day-marks/v1";
  seq: number;
  marks: DayMark[];
}
export type DayMarkKey = { table: DayMarkTable; recordId: string; actId: string | null; date: string };
export { appendMark, removeMark, findMark, sameActId } from "./impl/marks";
