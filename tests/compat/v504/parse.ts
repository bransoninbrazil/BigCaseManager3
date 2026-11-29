/**
 * 5.0.4 解析器（只读参考副本）。parseTableFile 逐字复制自 v5.0.4（6ad49fb）src/case/tables.ts:473-509；
 * isRecord/fileNameOfPath 同文件 201-219 行等价；trash/day-marks/case-order 读取条件取自 v320/data.ts:1127-1131、day-marks-400.ts。
 * 只供验收第 4 条使用，不进插件包。
 */
export type FeishuField = { id: string; name: string; type: string; multiple?: boolean | null; options?: unknown[] };
export type FeishuRecord = { record_id: string; [key: string]: unknown };
export type TableFile = { seq: number; fields: FeishuField[]; records: FeishuRecord[]; [key: string]: unknown };
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function fileNameOfPath(path: string): string {
  return path.split("/").pop() ?? path;
}
export function parseTableFile(text: string, path: string): { ok: true; file: TableFile } | { ok: false; error: string } {
  const name = fileNameOfPath(path);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: `${name} 不是合法 JSON。` };
  }
  if (!isRecord(value)) return { ok: false, error: `${name} 不是对象。` };
  const seq = value.seq;
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) {
    return { ok: false, error: `${name} 的 seq 必须是 ≥1 的整数。` };
  }
  if (!Array.isArray(value.fields)) return { ok: false, error: `${name} 缺少 fields 数组。` };
  if (!Array.isArray(value.records)) return { ok: false, error: `${name} 缺少 records 数组。` };
  const fields: FeishuField[] = [];
  for (const item of value.fields) {
    if (!isRecord(item) || typeof item.name !== "string") {
      return { ok: false, error: `${name} 的 fields 有一条不合法。` };
    }
    fields.push({
      id: typeof item.id === "string" ? item.id : "",
      name: item.name,
      type: typeof item.type === "string" ? item.type : "text",
      ...(item.multiple !== undefined ? { multiple: item.multiple as boolean | null } : {}),
      ...(item.options !== undefined ? { options: item.options as unknown[] } : {}),
    });
  }
  const records: FeishuRecord[] = [];
  for (const item of value.records) {
    if (!isRecord(item) || typeof item.record_id !== "string" || item.record_id.trim() === "") {
      return { ok: false, error: `${name} 有一条记录缺少 record_id。` };
    }
    records.push(item as FeishuRecord);
  }
  return { ok: true, file: { ...(value as TableFile), seq, fields, records } };
}

export function readTrash504(text: string): boolean {
  const parsed = JSON.parse(text) as Record<string, unknown> | null;
  return !!parsed && parsed.schema === "bigcase-trash/v1" && Array.isArray(parsed.entries) && typeof parsed.seq === "number";
}
export function readDayMarks504(text: string): boolean {
  const parsed = JSON.parse(text) as Record<string, unknown> | null;
  return !!parsed && parsed.schema === "bigcase-day-marks/v1" && Array.isArray(parsed.marks) && typeof parsed.seq === "number";
}
export function readActionLines504(text: string): boolean {
  return text.split("\n").filter(Boolean).every((l) => {
    const v = JSON.parse(l) as Record<string, unknown>;
    return typeof v.action_id === "string" && typeof v.ts === "string" && typeof v.type === "string" && v.source === "plugin";
  });
}
