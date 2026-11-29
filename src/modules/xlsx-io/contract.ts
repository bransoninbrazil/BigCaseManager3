/** L1 xlsx-io：自写 zip/xml，不引第三方库。界面只经 Store 取预览和触发导入/导出。 */
import type { ColumnMap } from "./impl/headers";
export type { ColumnMap };
export { MAX_XLSX_BYTES, XLSX_SHEET_ITEMS, XLSX_SHEET_GUIDE, TEMPLATE_FILENAME, COLS_17, type Col17 } from "./constants";

export { writeXlsx, readXlsx, readXlsxSheets } from "./impl/xlsx-xml";
export { parseImportInstant, formatExportInstant, isExcelSerial } from "./impl/dates";
export { normalizeHeader, detectTemplate, mapColumns, cell } from "./impl/headers";
export { builtInTemplate } from "./impl/template";

export interface XlsxIo {
  MAX_XLSX_BYTES: number;
  COLS_17: readonly string[];
  XLSX_SHEET_ITEMS: string;
  TEMPLATE_FILENAME: string;
  writeXlsx(sheets: { name: string; rows: (string | number | null)[][] }[]): Uint8Array;
  readXlsx(bytes: Uint8Array): Promise<string[][]>;
  builtInTemplate(): Uint8Array;
  formatExportInstant(isoOrDate: string | null, withTimeFallback: boolean): string;
  parseImportInstant(raw: string, withTime: boolean): { date: string; time: string | null } | null;
  mapColumns(headers: readonly string[]): ColumnMap | null;
  cell(row: readonly string[], map: ColumnMap, col: string): string;
}
