/** xlsx-io 叶常量：无 import。 */
export const MAX_XLSX_BYTES = 5 * 1024 * 1024;
export const XLSX_SHEET_ITEMS = "事项";
export const XLSX_SHEET_GUIDE = "填写说明";
export const TEMPLATE_FILENAME = "BigCaseManager3-上传模板-17列.xlsx";
export const COLS_17 = [
  "任务属性", "一级目录", "二级目录", "大事件跟进", "简称", "具体工作",
  "事项目标完成时间", "跟进节奏", "完成时间预期", "完成状态", "备注",
  "负责人", "协助人", "事项编号", "记录ID", "紧急", "创建时间",
] as const;
export type Col17 = (typeof COLS_17)[number];
