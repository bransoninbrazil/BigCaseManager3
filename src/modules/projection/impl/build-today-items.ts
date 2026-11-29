/** 审合时改（A）：当下清单四档事项与无日期「全部」区。 */
import type { Item, Case } from "../../schema/contract";
import type { FlowSpec, ItemRow, TodayBucket, TodayCard, TodayGroup, TodaySpec, TodayUndated } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { applyFilters, caseMap, cmpTime, isBotRow, resolveLabels, toItemRow } from "./build-flow";
import { STORAGE_OFFSET } from "../../timezone/contract";

export function addCivilDays(day: string, n: number): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return day;
  const next = new Date(Date.UTC(y, m - 1, d + n));
  const yy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(next.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function todayOf(context: ProjectionContext): string {
  if (context.today !== undefined && context.today !== "") return context.today.slice(0, 10);
  return "";
}

/** 5.0.4 formatDue / isDateOnlyDue：纯日期或存储时区午夜用当天日历日，不换设备时区；带钟点的仍按设备日。 */
const SH_MIDNIGHT_DATE_ONLY = new RegExp(`^(\\d{4}-\\d{2}-\\d{2})T00:00:00(\\.000)?${STORAGE_OFFSET.replace("+", "\\+")}$`);

export function dueDeviceDay(due: string | null, context: ProjectionContext): string | null {
  if (due === null || due === "") return null;
  const s = due.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s)) return s.slice(0, 10);
  const midnight = SH_MIDNIGHT_DATE_ONLY.exec(s);
  if (midnight) return midnight[1]!;
  if (!s.includes("T")) return s.slice(0, 10);
  return context.dayOf !== undefined ? context.dayOf(s) : s.slice(0, 10);
}

interface Row {
  item: Item;
  primary: string;
  secondary: string;
  caseId: string | null;
  caseName: string | null;
  index: number;
}

function isClosed(item: Item): boolean {
  return item.status === "完成" || item.status === "取消";
}

/** 当下清单逐条列出未关闭事项，不按链只留最新（同链 I1 今天、I2 逾期要同时出现）。 */
function openRows(items: readonly Item[], cases: ReadonlyMap<string, Case>): Row[] {
  const out: Row[] = [];
  items.forEach((item, index) => {
    if (item.archived || isClosed(item)) return;
    out.push({ item, index, ...resolveLabels(item, cases) });
  });
  return out;
}

function flowSpec(spec: TodaySpec): FlowSpec {
  return { view: "flow", status: "open", primary: spec.primary, priority: spec.priority, who: spec.who };
}

function bucketOf(day: string, today: string): TodayBucket | "undated" | null {
  if (day < today) return "overdue";
  if (day === today) return "today";
  if (day === addCivilDays(today, 1)) return "tomorrow";
  if (day === addCivilDays(today, 2)) return "dayAfter";
  return null;
}

function groupKey(row: Row): string {
  return `${row.primary}/${row.secondary}`;
}

function compareRows(a: Row, b: Row): number {
  const da = a.item.due ?? "";
  const db = b.item.due ?? "";
  if (da !== db) {
    if (da === "") return 1;
    if (db === "") return -1;
    return da < db ? -1 : 1;
  }
  const t = cmpTime(a.item.createdAt, b.item.createdAt);
  return t !== 0 ? t : a.index - b.index;
}

function toGroups(rows: readonly Row[], revision: number, keys: Readonly<Record<string, string>>): TodayGroup[] {
  const sorted = rows.slice().sort(compareRows);
  const map = new Map<string, { primary: string; secondary: string; colorKey: string; rows: ItemRow[] }>();
  const order: string[] = [];
  for (const row of sorted) {
    const key = groupKey(row);
    let g = map.get(key);
    if (g === undefined) {
      const first = toItemRow(row, revision, keys);
      g = { primary: row.primary, secondary: row.secondary, colorKey: first.colorKey, rows: [] };
      map.set(key, g);
      order.push(key);
    }
    g.rows.push(toItemRow(row, revision, keys));
  }
  order.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return order.map((k) => {
    const g = map.get(k);
    if (g === undefined) return { key: k, primary: "", secondary: "", colorKey: "", rows: [] };
    return { key: k, primary: g.primary, secondary: g.secondary, colorKey: g.colorKey, rows: g.rows };
  });
}

function whoOf(item: Item, mine: ReadonlySet<string>, normalize: (n: string) => string | null): "mine" | "others" {
  const names = [...item.owners, ...item.helpers];
  if (names.length === 0) return "mine";
  for (const n of names) {
    if (mine.has(n)) return "mine";
    const norm = normalize(n);
    if (norm !== null && mine.has(norm)) return "mine";
  }
  return "others";
}

const BUCKETS: readonly TodayBucket[] = ["overdue", "today", "tomorrow", "dayAfter"];

export interface TodayItems {
  cards: TodayCard[];
  undated: TodayUndated;
  botsHidden: number;
  who: { mine: number; others: number; all: number };
}

export function buildTodayItems(data: ParsedData, spec: TodaySpec, context: ProjectionContext, today: string): TodayItems {
  const cases = caseMap(data.cases);
  const keys = data.options.primaryColors;
  const filtered = applyFilters(openRows(data.items, cases), flowSpec(spec));
  const located: { row: Row; place: TodayBucket | "undated" }[] = [];
  for (const row of filtered) {
    const day = dueDeviceDay(row.item.due, context);
    if (day === null) located.push({ row, place: "undated" });
    else {
      const b = bucketOf(day, today);
      if (b !== null) located.push({ row, place: b });
    }
  }
  const botsHidden = located.filter((x) => isBotRow(x.row.item, data.bots)).length;
  const visible = located.filter((x) => !isBotRow(x.row.item, data.bots));
  let mine = 0;
  let others = 0;
  for (const x of visible) {
    if (whoOf(x.row.item, context.mine, data.normalize) === "mine") mine += 1;
    else others += 1;
  }
  const afterWho = spec.who === "all"
    ? visible
    : visible.filter((x) => whoOf(x.row.item, context.mine, data.normalize) === spec.who);
  const by: Record<TodayBucket | "undated", Row[]> = { overdue: [], today: [], tomorrow: [], dayAfter: [], undated: [] };
  for (const x of afterWho) by[x.place].push(x.row);
  const cards: TodayCard[] = BUCKETS.map((bucket) => {
    const groups = toGroups(by[bucket], context.revision, keys);
    return { bucket, groups, count: groups.reduce((n, g) => n + g.rows.length, 0) };
  });
  const undatedGroups = toGroups(by.undated, context.revision, keys);
  const undated: TodayUndated = { groups: undatedGroups, count: undatedGroups.reduce((n, g) => n + g.rows.length, 0) };
  return { cards, undated, botsHidden, who: { mine, others, all: mine + others } };
}
