import { colorKeyOf } from "../../catalog-store/contract";
import type { Daily, DailyStatus, Person } from "../../schema/contract";
import type { CaseRow, DailyGroupRow, DailyPageResult, DailyPageSpec, DailyRow } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import { caseMap } from "./build-flow";
import type { ParsedData } from "./build-projection";

function parseDailyOrder(text: string | null): { groups: string[]; items: Record<string, string[]> } {
  if (text === null || text === "") return { groups: [], items: {} };
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { groups: [], items: {} };
    const rec = raw as { groups?: unknown; items?: unknown };
    const groups = Array.isArray(rec.groups) ? rec.groups.filter((id): id is string => typeof id === "string") : [];
    const items: Record<string, string[]> = {};
    if (typeof rec.items === "object" && rec.items !== null && !Array.isArray(rec.items)) {
      for (const [key, value] of Object.entries(rec.items as Record<string, unknown>)) {
        if (Array.isArray(value)) items[key] = value.filter((id): id is string => typeof id === "string");
      }
    }
    return { groups, items };
  } catch {
    return { groups: [], items: {} };
  }
}

function orderBy(ids: readonly string[], preferred: readonly string[]): string[] {
  const belong = new Set(ids);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of preferred) {
    if (!belong.has(id) || seen.has(id)) continue;
    out.push(id);
    seen.add(id);
  }
  for (const id of ids) {
    if (seen.has(id)) continue;
    out.push(id);
    seen.add(id);
  }
  return out;
}

function isDoneStatus(status: DailyStatus | null): boolean {
  return status === "已完成" || status === "取消";
}

function personIdsOf(names: readonly string[], people: readonly Person[]): string[] {
  const out: string[] = [];
  for (const name of names) {
    const found = people.find((p) => !p.inactive && (p.name === name || p.aliases.includes(name)));
    if (found !== undefined) out.push(found.id);
  }
  return out;
}

function toRow(daily: Daily, data: ParsedData, context: ProjectionContext): DailyRow {
  const people = data.options.people;
  return {
    recordId: daily.recordId,
    name: daily.name,
    itemNumber: daily.itemNumber,
    caseTitle: daily.caseTitle,
    caseId: daily.caseId,
    itemId: daily.itemId,
    primary: daily.primary,
    secondary: daily.secondary,
    colorKey: colorKeyOf(data.options.primaryColors, daily.primary, daily.secondary),
    owners: daily.owners,
    helpers: daily.helpers,
    ownerIds: personIdsOf(daily.owners, people),
    helperIds: personIdsOf(daily.helpers, people),
    due: daily.due,
    feedbackAt: daily.feedbackAt,
    progress: daily.progress,
    percent: daily.percent,
    status: daily.status,
    statusRaw: daily.statusRaw,
    revision: context.revision,
  };
}

function caseRowOf(cases: ReturnType<typeof caseMap>, caseId: string, data: ParsedData, context: ProjectionContext): CaseRow | null {
  const kase = cases.get(caseId);
  if (kase === undefined) return null;
  return {
    ...kase,
    revision: context.revision,
    colorKey: colorKeyOf(data.options.primaryColors, kase.primary, kase.secondary),
  };
}

/** query { view: "daily" }：按大事项分组，未挂置底，完成状态筛选。 */
export function buildDailyPage(data: ParsedData, spec: DailyPageSpec, context: ProjectionContext): DailyPageResult {
  const afterPrimary = data.dailies.filter((d) => spec.primary === null || d.primary === spec.primary);
  const open = afterPrimary.filter((d) => !isDoneStatus(d.status)).length;
  const done = afterPrimary.filter((d) => isDoneStatus(d.status)).length;
  const visibleDailies = afterPrimary.filter((d) => {
    if (spec.status === "open") return !isDoneStatus(d.status);
    if (spec.status === "done") return isDoneStatus(d.status);
    return true;
  });

  const buckets = new Map<string, Daily[]>();
  const nameOf = new Map<string, string>();
  for (const daily of visibleDailies) {
    const key = daily.caseId ?? "";
    const list = buckets.get(key);
    if (list === undefined) buckets.set(key, [daily]);
    else list.push(daily);
    if (key !== "" && !nameOf.has(key)) nameOf.set(key, daily.caseTitle ?? key);
  }

  const order = parseDailyOrder(data.dailyOrderText);
  const hungIds = orderBy([...buckets.keys()].filter((k) => k !== ""), order.groups);
  const cases = caseMap(data.cases);
  const groups: DailyGroupRow[] = [];

  const pushGroup = (key: string, caseId: string | null, caseName: string, rowsIn: Daily[]): void => {
    const preferred = order.items[key] ?? [];
    const ordered = orderBy(rowsIn.map((d) => d.recordId), preferred);
    const byId = new Map(rowsIn.map((d) => [d.recordId, d]));
    const rows = ordered.map((id) => toRow(byId.get(id)!, data, context));
    const kase = caseId !== null ? caseRowOf(cases, caseId, data, context) : null;
    groups.push({
      key,
      caseId,
      caseName,
      case: kase,
      colorKey: kase?.colorKey ?? (rows[0]?.colorKey ?? ""),
      rows,
    });
  };

  for (const id of hungIds) {
    const rowsIn = buckets.get(id);
    if (rowsIn === undefined) continue;
    const kase = cases.get(id);
    pushGroup(id, id, kase?.name ?? nameOf.get(id) ?? id, rowsIn);
  }
  const loose = buckets.get("");
  if (loose !== undefined) pushGroup("", null, "未挂大事项", loose);

  const visible = groups.reduce((n, g) => n + g.rows.length, 0);
  return {
    view: "daily",
    groups,
    counts: { visible, groups: groups.length, open, done },
    options: data.options,
    revision: context.revision,
  };
}
