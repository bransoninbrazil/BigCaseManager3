import type { ExcelCol } from "./excel-port";

export type ExcelEditor = "kind" | "primary" | "secondary" | "case" | "abbr" | "text" | "date" | "dateTime" | "status" | "note" | "owner" | "helpers";
/** wide = 容器 >1024 时冻结；both = 宽窄窗都冻结；null = 不冻结。 */
export type ExcelFreeze = "wide" | "both" | null;
export interface ExcelColumn { col: ExcelCol; label: string; optional: boolean; editor: ExcelEditor; freeze: ExcelFreeze }

export const EXCEL_COLUMNS: readonly ExcelColumn[] = [
  { col: "kind", label: "类型", optional: false, editor: "kind", freeze: "wide" },
  { col: "primary", label: "一级", optional: false, editor: "primary", freeze: "wide" },
  { col: "secondary", label: "二级", optional: false, editor: "secondary", freeze: "wide" },
  { col: "caseName", label: "所属事项", optional: false, editor: "case", freeze: "wide" },
  { col: "short", label: "简称", optional: false, editor: "abbr", freeze: "wide" },
  { col: "work", label: "具体工作", optional: false, editor: "text", freeze: "both" },
  { col: "target", label: "目标完成", optional: true, editor: "date", freeze: null },
  { col: "rhythm", label: "跟进节奏", optional: true, editor: "text", freeze: null },
  { col: "due", label: "计划完成", optional: false, editor: "dateTime", freeze: null },
  { col: "status", label: "状态", optional: false, editor: "status", freeze: null },
  { col: "note", label: "备注", optional: false, editor: "note", freeze: null },
  { col: "owners", label: "负责人", optional: false, editor: "owner", freeze: null },
  { col: "helpers", label: "协助人", optional: false, editor: "helpers", freeze: null },
];

export const KIND_OPTIONS: readonly ("未完事项" | "临时追加")[] = ["未完事项", "临时追加"];
export const STATUS_OPTIONS: readonly ("未开始" | "进行中" | "延期" | "完成" | "取消")[] = ["未开始", "进行中", "延期", "完成", "取消"];

export function columnOf(col: ExcelCol): ExcelColumn {
  const found = EXCEL_COLUMNS.find((c) => c.col === col);
  if (!found) throw new Error(`unknown column ${col}`);
  return found;
}
