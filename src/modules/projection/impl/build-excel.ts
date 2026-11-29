/** 0.0.6 Excel 表格投影：pending 事项 + 临时追加；排除日常/例行/机器人行。 */
import type { Item, Person } from "../../schema/contract";
import type {
  ExcelCol, ExcelDate, ExcelFacet, ExcelFilters, ExcelResult, ExcelRow, ExcelSort, ExcelSpec, ExcelStatusTab, ExcelWho,
} from "../../store/contract";
import { colorKeyOf, isPriorityCategory } from "../../catalog-store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { isBotRow, resolveLabels, splitTitle, whoOf } from "./build-flow";

const COLS: readonly ExcelCol[] = [
  "kind", "primary", "secondary", "caseName",
  "short", "work",
  "target", "rhythm", "due",
  "status", "note", "owners", "helpers",
];

type Built = { row: ExcelRow; createdAt: string | null; index: number };

function personIdsOf(names: readonly string[], people: readonly Person[]): string[] {
  const out: string[] = [];
  for (const name of names) {
    const found = people.find((p) => !p.inactive && (p.name === name || p.aliases.includes(name)));
    if (found !== undefined) out.push(found.id);
  }
  return out;
}

function excelDate(raw: string | null, dateOnly: boolean, context: ProjectionContext): ExcelDate | null {
  if (raw === null) return null;
  const s = raw.trim();
  if (s === "") return null;
  if (!s.includes("T")) return { date: s.slice(0, 10), time: null };
  const tz = context.deviceTimeZone ?? "system";
  if (context.formatLocal === undefined) {
    const date = s.slice(0, 10);
    return { date, time: dateOnly ? null : null };
  }
  const date = context.formatLocal(s, tz, "date");
  return { date, time: dateOnly ? null : context.formatLocal(s, tz, "time") };
}

function dueCell(due: ExcelDate | null): string {
  if (due === null) return "";
  return due.time === null ? due.date : `${due.date} ${due.time}`;
}

function joinNames(names: readonly string[]): string {
  return names.join("、");
}

function cellsOf(row: Omit<ExcelRow, "cells">): Record<ExcelCol, string> {
  return {
    kind: row.kind,
    primary: row.primary,
    secondary: row.secondary,
    caseName: row.caseName,
    short: row.short,
    work: row.work,
    target: row.target === null ? "" : row.target.date,
    rhythm: row.rhythm,
    due: dueCell(row.due),
    status: row.status,
    note: row.note,
    owners: joinNames(row.owners),
    helpers: joinNames(row.helpers),
  };
}

function toExcelRow(item: Item, data: ParsedData, context: ProjectionContext, cases: ReadonlyMap<string, import("../../schema/contract").Case>, abbrOnly: boolean): ExcelRow {
  const labels = resolveLabels(item, cases);
  const parts = abbrOnly ? { short: item.name, work: "" } : splitTitle(item.name);
  const cancelled = item.status === "取消";
  const base: Omit<ExcelRow, "cells"> = {
    recordId: item.recordId,
    kind: item.kind,
    primary: labels.primary,
    secondary: labels.secondary,
    caseId: labels.caseId,
    caseName: labels.caseName ?? "",
    short: parts.short,
    work: parts.work,
    abbrOnly,
    target: excelDate(item.target, true, context),
    rhythm: item.rhythm ?? "",
    rhythmHint: item.rhythmHint ?? null,
    due: excelDate(item.due, false, context),
    status: item.status,
    note: item.note,
    owners: [...item.owners],
    helpers: [...item.helpers],
    ownerIds: personIdsOf(item.owners, data.options.people),
    helperIds: personIdsOf(item.helpers, data.options.people),
    colorKey: colorKeyOf(data.options.primaryColors, labels.primary, labels.secondary),
    cancelled,
    faded: cancelled,
    revision: context.revision,
  };
  return { ...base, cells: cellsOf(base) };
}

function matchesStatus(row: ExcelRow, status: ExcelStatusTab): boolean {
  if (status === "open") return row.status !== "完成" && row.status !== "取消";
  if (status === "done") return row.status === "完成";
  return true;
}

function matchesPriority(row: ExcelRow): boolean {
  return isPriorityCategory(row.primary, row.secondary);
}

function applySearch(rows: readonly Built[], search: string): Built[] {
  const q = search.trim().toLowerCase();
  if (q === "") return rows.slice();
  return rows.filter((r) => COLS.some((col) => r.row.cells[col].toLowerCase().includes(q)));
}

function applyColumnFilters(rows: readonly Built[], filters: ExcelFilters): Built[] {
  let out = rows.slice();
  for (const col of COLS) {
    const allowed = filters[col];
    if (allowed === undefined || allowed.length === 0) continue;
    const set = new Set(allowed);
    out = out.filter((r) => set.has(r.row.cells[col]));
  }
  return out;
}

function facetsOf(rows: readonly Built[]): Record<ExcelCol, ExcelFacet[]> {
  const out = {} as Record<ExcelCol, ExcelFacet[]>;
  for (const col of COLS) {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const v = r.row.cells[col];
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    out[col] = [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  }
  return out;
}

function compareCells(a: string, b: string, dir: "asc" | "desc"): number {
  const aEmpty = a === "";
  const bEmpty = b === "";
  if (aEmpty !== bEmpty) {
    if (dir === "asc") return aEmpty ? 1 : -1;
    return aEmpty ? -1 : 1;
  }
  if (a === b) return 0;
  const cmp = a < b ? -1 : 1;
  return dir === "asc" ? cmp : -cmp;
}

function sortRows(rows: Built[], sort: ExcelSort): ExcelRow[] {
  const ordered = rows.slice();
  ordered.sort((a, b) => {
    if (sort !== null) {
      const c = compareCells(a.row.cells[sort.col], b.row.cells[sort.col], sort.dir);
      if (c !== 0) return c;
    }
    const ca = a.createdAt ?? "";
    const cb = b.createdAt ?? "";
    if (ca !== cb) return ca < cb ? -1 : 1;
    return a.index - b.index;
  });
  return ordered.map((r) => r.row);
}

export function buildExcel(data: ParsedData, spec: ExcelSpec, context: ProjectionContext): ExcelResult {
  const cases = new Map(data.cases.map((c) => [c.caseId, c]));
  const source: Item[] = [];
  let botsHidden = 0;
  for (const item of data.items) {
    if (item.archived) continue;
    if (item.kind !== "未完事项" && item.kind !== "临时追加") continue;
    if (isBotRow(item, data.bots)) { botsHidden += 1; continue; }
    source.push(item);
  }

  const built: Built[] = source.map((item, index) => ({
    row: toExcelRow(item, data, context, cases, data.abbrOnly.has(item.recordId)),
    createdAt: item.createdAt,
    index,
  }));

  let rows = built;
  if (spec.primary !== null) rows = rows.filter((r) => r.row.primary === spec.primary);
  if (spec.priority) rows = rows.filter((r) => matchesPriority(r.row));
  const who: ExcelWho = spec.who ?? "all";
  if (who !== "all") {
    const ownersOf = new Map(source.map((item) => [item.recordId, item]));
    rows = rows.filter((r) => {
      const item = ownersOf.get(r.row.recordId);
      if (item === undefined) return false;
      return whoOf(item, context.mine, data.normalize) === who;
    });
  }
  const status: ExcelStatusTab = spec.status ?? "open";
  rows = rows.filter((r) => matchesStatus(r.row, status));
  rows = applySearch(rows, spec.search ?? "");

  const total = rows.length;
  const facets = facetsOf(rows);
  rows = applyColumnFilters(rows, spec.filters ?? {});
  const visibleRows = sortRows(rows, spec.sort ?? null);

  return {
    view: "excel",
    rows: visibleRows,
    counts: { total, visible: visibleRows.length, botsHidden },
    facets,
    options: data.options,
    revision: context.revision,
  };
}
