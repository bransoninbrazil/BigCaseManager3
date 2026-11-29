/** 沙盒侧车 excel-local.json：abbrOnly 标记。查询路径坏值当空，不阻止读 pending。 */
export interface ExcelLocalDoc {
  schema: "bigcase-excel-local/v1";
  seq: number;
  abbrOnly: { [recordId: string]: true };
}

export function emptyExcelLocal(): ExcelLocalDoc {
  return { schema: "bigcase-excel-local/v1", seq: 0, abbrOnly: {} };
}

export function parseExcelLocal(text: string | null): ExcelLocalDoc {
  if (text === null || text.trim() === "") return emptyExcelLocal();
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== "object" || raw === null) return emptyExcelLocal();
    const obj = raw as Record<string, unknown>;
    if (obj["schema"] !== "bigcase-excel-local/v1") return emptyExcelLocal();
    const abbr = obj["abbrOnly"];
    if (typeof abbr !== "object" || abbr === null || Array.isArray(abbr)) return emptyExcelLocal();
    const abbrOnly: { [recordId: string]: true } = {};
    for (const [key, value] of Object.entries(abbr as Record<string, unknown>)) {
      if (value === true) abbrOnly[key] = true;
    }
    const seq = typeof obj["seq"] === "number" ? obj["seq"] : 0;
    return { schema: "bigcase-excel-local/v1", seq, abbrOnly };
  } catch {
    return emptyExcelLocal();
  }
}
