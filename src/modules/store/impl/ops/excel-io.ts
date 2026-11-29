/** Excel 导出/模板/预览：xlsx 实现由 loadXlsx 注入，本文件不静态引用 xlsx-io 实现。 */
import type { ExcelFile, ImportPreview, Result } from "../../contract";
import type { StoreRuntime } from "../source";
import { buildExcelExport, buildImportPreview } from "../../../item-ops/contract";
import type { XlsxIo } from "../../../xlsx-io/contract";

async function loadOrFail(rt: StoreRuntime): Promise<Result<XlsxIo>> {
  const load = rt.deps.loadXlsx;
  if (!load) return { ok: false, error: { code: "xlsx_unavailable" } };
  try {
    return { ok: true, value: await load() };
  } catch {
    return { ok: false, error: { code: "xlsx_unavailable" } };
  }
}

export async function exportExcelOp(rt: StoreRuntime): Promise<Result<ExcelFile>> {
  const io = await loadOrFail(rt);
  if (!io.ok) return io;
  if (!rt.snapshot) return { ok: false, error: { code: "io_failed" } };
  return buildExcelExport(rt.snapshot, rt.deps.clock, io.value);
}

export async function excelTemplateOp(rt: StoreRuntime): Promise<Result<ExcelFile>> {
  const io = await loadOrFail(rt);
  if (!io.ok) return io;
  return { ok: true, value: { filename: io.value.TEMPLATE_FILENAME, bytes: io.value.builtInTemplate() } };
}

export async function previewImportOp(rt: StoreRuntime, bytes: Uint8Array): Promise<Result<ImportPreview>> {
  const io = await loadOrFail(rt);
  if (!io.ok) return io;
  if (!rt.snapshot) return { ok: false, error: { code: "io_failed" } };
  return buildImportPreview(bytes, rt.snapshot, rt.deps.clock, io.value);
}
