/** dist/xlsx.js 入口：只打包 L1 zip/xml/模板，不引用 store。 */
import { COLS_17, MAX_XLSX_BYTES, TEMPLATE_FILENAME, XLSX_SHEET_ITEMS } from "./constants";
import { writeXlsx, readXlsx } from "./impl/xlsx-xml";
import { builtInTemplate } from "./impl/template";
import { formatExportInstant, parseImportInstant } from "./impl/dates";
import { mapColumns, cell } from "./impl/headers";
import type { XlsxIo } from "./contract";

const api: XlsxIo = {
  MAX_XLSX_BYTES,
  COLS_17,
  XLSX_SHEET_ITEMS,
  TEMPLATE_FILENAME,
  writeXlsx,
  readXlsx,
  builtInTemplate,
  formatExportInstant,
  parseImportInstant,
  mapColumns,
  cell,
};

export default api;
export {
  MAX_XLSX_BYTES, COLS_17, XLSX_SHEET_ITEMS, TEMPLATE_FILENAME,
  writeXlsx, readXlsx, builtInTemplate, formatExportInstant, parseImportInstant, mapColumns, cell,
};
