import type {
  ExcelCol,
  ExcelDate,
  ExcelFacet,
  ExcelFilters,
  ExcelResult,
  ExcelRow,
  ExcelSort,
  ExcelSpec,
  ExcelStatusTab,
  ExcelWho,
  ItemInput,
  Options,
} from "../../modules/store/contract";

/** 0.0.6 Excel 表格端口：形状直接取自 A 的 data-api-006（ExcelResult）。 */
export type { ExcelCol, ExcelDate, ExcelFacet, ExcelFilters, ExcelSort, ExcelStatusTab, ExcelWho };
export type ExcelRowVM = ExcelRow;
export type ExcelQuery = Omit<ExcelSpec, "view">;
export type ExcelVM = Omit<ExcelResult, "view"> & { options: Options };
export type ExcelInput = ItemInput;
export type ExcelPatch = Partial<ItemInput>;
export type ExcelNoticeCode = "follow_case" | "row_will_leave";

/** 失败带 field（格内红字定位）；成功带 notices 与可选撤销。 */
export type ExcelWrite =
  | { ok: true; recordId?: string; notices: readonly ExcelNoticeCode[]; undo?: () => Promise<ExcelWrite> }
  | { ok: false; message: string; field: string | null };

export interface ExcelPort {
  load(query: ExcelQuery): ExcelVM;
  subscribe(listener: () => void): () => void;
  /** 新行补齐必填后写入；成功带 recordId，undo = item.delete。 */
  create(input: ExcelInput): Promise<ExcelWrite>;
  /** 逐格写；undo 用 previous.item 回写（挂大事项时不带一二级）。 */
  update(recordId: string, patch: ExcelPatch): Promise<ExcelWrite>;
  /** 进回收站；undo = trash.restore。 */
  remove(recordId: string): Promise<ExcelWrite>;
  /** 下拉「新建」：成功后 recordId 字段放新建 caseId（大事项）或名称（二级/简称）。 */
  createCase(name: string, primary: string, secondary: string): Promise<ExcelWrite>;
  createSecondary(primary: string, name: string): Promise<ExcelWrite>;
  createAbbr(caseId: string | null, name: string): Promise<ExcelWrite>;
  /** 简称下拉：按大事项收窄（query options caseId）。 */
  abbrsOf(caseId: string | null): readonly string[];
  /** 级联下拉：二级按一级、大事项按一级+二级收窄（query options）。 */
  optionsFor(primary: string | null, secondary: string | null): Options;
}
