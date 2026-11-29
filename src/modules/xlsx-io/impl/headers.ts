import { COLS_17 } from "../constants";

const ALIASES: Readonly<Record<string, string>> = {
  一级: "一级目录",
  二级: "二级目录",
  大事项: "大事件跟进",
  目标完成时间: "事项目标完成时间",
  状态: "完成状态",
};

/** 去空白、去掉括号注释。 */
export function normalizeHeader(raw: string): string {
  let s = raw.replace(/\s+/g, "").trim();
  s = s.replace(/（[^）]*）/g, "").replace(/\([^)]*\)/g, "");
  if (ALIASES[s] !== undefined) return ALIASES[s]!;
  return s;
}

export interface ColumnMap {
  mode: "v17" | "v16";
  index: Partial<Record<string, number>>;
}

export function detectTemplate(headers: readonly string[]): "v17" | "v16" | "invalid" {
  const norm = headers.map(normalizeHeader);
  const has = (n: string) => norm.includes(n);
  const oldName = has("事项") && !(has("简称") && has("具体工作"));
  if (oldName) {
    if (!has("一级目录") || !has("事项")) return "invalid";
    return "v16";
  }
  if (!has("一级目录")) return "invalid";
  if (!has("简称") && !has("具体工作")) return "invalid";
  return "v17";
}

export function mapColumns(headers: readonly string[]): ColumnMap | null {
  const mode = detectTemplate(headers);
  if (mode === "invalid") return null;
  const index: Partial<Record<string, number>> = {};
  headers.forEach((h, i) => {
    const n = normalizeHeader(h);
    const key = n === "事项" ? "事项" : (COLS_17 as readonly string[]).includes(n) ? n : n;
    if (index[key] === undefined) index[key] = i;
  });
  // 别名已在 normalizeHeader 里归到正式名
  return { mode, index };
}

export function cell(row: readonly string[], map: ColumnMap, col: string): string {
  const i = map.index[col];
  if (i === undefined) return "";
  return (row[i] ?? "").trim();
}
