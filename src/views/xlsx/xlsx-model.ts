import type { ImportPerson, ImportPreview, ImportPreviewRow, ItemInput } from "../../modules/store/contract";

export const DESKTOP_ONLY_TEXT = "请在电脑上操作";
export const TEMPLATE_LABEL = "下载 17 列模板";

/** 行状态文案：新增 / 跳过（已存在）/ 跳过（示例）/ 错误。 */
export function statusText(row: ImportPreviewRow): string {
  if (row.status === "new") return "新增";
  if (row.status === "error") return "错误";
  return row.skipReason === "example" ? "跳过（示例）" : "跳过（已存在）";
}

/** 人名：已识别且原名≠飞书名 →「原名 → 飞书名」；未识别 →「原名（未识别）」。 */
export function personText(p: ImportPerson): string {
  if (!p.resolved) return `${p.raw}（未识别）`;
  return p.raw === p.display ? p.display : `${p.raw} → ${p.display}`;
}

export function peopleText(list: readonly ImportPerson[] | undefined): string {
  return (list ?? []).map(personText).join("、");
}

/** 事项标题：优先 name，否则 简称-具体工作 / 其一。 */
export function rowTitle(row: ImportPreviewRow): string {
  if (row.name) return row.name;
  const s = row.short ?? "";
  const w = row.work ?? "";
  return s && w ? `${s}-${w}` : s || w;
}

/** 摘要：「共 N 行 · 新增 a · 跳过 s · 错误 e」。 */
export function summaryText(p: ImportPreview): string {
  const s = p.summary;
  return `共 ${s.total} 行 · 新增 ${s.added} · 跳过 ${s.skipped} · 错误 ${s.errors}`;
}

export function emptyText(p: ImportPreview): string {
  return p.emptyReason === "header_only" ? "文件只有表头，没有数据行" : "文件里没有可导入的行";
}

/** 确认时原样交给 excel.import 的条目（只取 status==="new" 且带 input 的行）。 */
export function importItems(p: ImportPreview): ItemInput[] {
  const out: ItemInput[] = [];
  for (const r of p.rows) {
    if (r.status === "new" && r.input !== undefined) out.push(r.input);
  }
  return out;
}

export function confirmLabel(p: ImportPreview): string {
  return `确认导入 ${importItems(p).length} 条`;
}
