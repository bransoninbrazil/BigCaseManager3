/** 0.1.0 新旧对照快照：只含记录 ID、事项编号与计数，不含姓名或标题。 */
export const TODAY = "2026-01-05";
export const MONTH = "2026-01";
export const DEVICE = { id: "dev-test", name: "test-device" } as const;
export const V504_RELEASE_SHA256 = "4993714ba1eadc90fc1947fc49196e9c843e5546c17891e4b99c9604dccd54f7";

export type Who = "mine" | "others" | "all";
export type StatusTab = "open" | "done" | "all";

export interface IdNumber { id: string; number: string }
export interface TrashRef { trashId: string; kind: string; ids: string[] }
export interface FlowCell { ids: string[]; visible: number; botsHidden: number }
export interface DoneCell { ids: string[]; byDay: Record<string, string[]> }
export interface TodayCell {
  buckets: Record<"overdue" | "today" | "tomorrow" | "dayAfter", string[]>;
  fixed: string[];
  done: string[];
  counts: { visible: number; undated: number; fixed: number; done: number; botsHidden: number };
}
export interface CalCell { itemIds: string[]; routineCount: number; routineDot: boolean }
export interface CatalogCell { open: number; done: number; cancelled: number }

export interface CompareSnap {
  side: "old" | "new";
  today: string;
  role: string;
  tables: {
    pending: IdNumber[];
    cases: IdNumber[];
    dailies: IdNumber[];
    routineGroups: IdNumber[];
    routineActs: string[];
    trash: TrashRef[];
    maxNumbers: Record<string, string>;
  };
  flow: Record<string, FlowCell>;
  done: Record<string, DoneCell>;
  todayView: Record<string, TodayCell>;
  calendar: Record<string, { inMonthDays: number; cells: Record<string, CalCell> }>;
  routine: { groupIds: string[]; actIds: string[]; groups: number; acts: number };
  daily: Record<string, { ids: string[]; visible: number; open: number; done: number }>;
  trashKinds: Record<string, string[]>;
  catalog: Record<string, CatalogCell>;
  excel: Record<string, { ids: string[]; numbers: string[] }>;
  download: { colCount: number; ids: string[]; numbers: string[] };
  hashesBefore: Record<string, string>;
  hashesAfter: Record<string, string>;
  writes: string[];
}

export interface DiffRow {
  item: string;
  oldValue: string;
  newValue: string;
  reason: string;
  action: "预期" | "需修" | "一致说明";
}

export function uniq(ids: readonly (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((x): x is string => typeof x === "string" && x !== ""))].sort();
}

export function flowKey(who: Who, primary: string | null, priority: boolean, status: StatusTab): string {
  return `${who}/${primary ?? "全部"}/${priority ? "重点" : "-"}/${status}`;
}

export function viewKey(who: Who, primary: string | null, priority: boolean): string {
  return `${who}/${primary ?? "全部"}/${priority ? "重点" : "-"}`;
}

export function setOf(rows: readonly IdNumber[]): string {
  return rows.map((r) => `${r.id}:${r.number}`).sort().join(",");
}

export function maxNumbers(nums: readonly string[]): Record<string, string> {
  const max: Record<string, string> = {};
  for (const n of nums) {
    const m = /^(.*?)(\d+)$/.exec(n.trim());
    if (m === null) continue;
    const prefix = m[1] ?? "";
    const digits = m[2] ?? "0";
    if (prefix === "") continue;
    const prev = max[prefix];
    const prevN = prev === undefined ? 0 : Number(/(\d+)$/.exec(prev)?.[1] ?? "0");
    if (prev === undefined || Number(digits) > prevN) max[prefix] = n.trim();
  }
  return Object.fromEntries(Object.entries(max).sort(([a], [b]) => a.localeCompare(b)));
}

export function sameHash(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

export function jsonOf(v: unknown): string {
  return JSON.stringify(v);
}

/** 旧查询把已是「组#动作」的 id 再拼成「组#组#动作」；对照时压成「组#动作」。 */
export function compactActId(id: string): string {
  const parts = id.split("#");
  if (parts.length >= 3 && parts[0] === parts[1]) return `${parts[0]}#${parts.slice(2).join("#")}`;
  return id;
}

/** 无完成日：产品与界面用 ""，旧采集把 null 写成 "null"。对照键统一。 */
export function dayKey(day: string | null | undefined): string {
  return day !== null && day !== undefined && day !== "" ? day : "null";
}
