import type { Snapshot } from "../../repo/contract";
import type { Item, Case, TrashEntry, Person, RoutineGroup, Daily } from "../../schema/contract";
import type { DayMarksDoc } from "../../day-marks/contract";
import type { Store, Options, OptionsResult, FlowSpec, TrashSpec, DoneSpec, StagesSpec, CatalogSpec, TodaySpec, CalendarSpec, RoutineSpec, DailyPageSpec, ExcelSpec, OptionsSpec, PeopleSpec } from "../../store/contract";
import type { Projection, ProjectionContext } from "../contract";
import { parseTable, parseTrash, parseItem, parseRoutine, parseDaily, parseExcelLocal } from "../../schema/contract";
import { createCatalogStore, type Catalog } from "../../catalog-store/contract";
import { createPeople } from "../../people/contract";
import { buildOptions } from "./build-options";
import { buildFlow } from "./build-flow";
import { buildTrash } from "./build-trash";
import { buildDone } from "./build-done";
import { buildStages } from "./build-stages";
import { buildCatalog } from "./build-catalog";
import { buildToday } from "./build-today";
import { buildCalendar } from "./build-calendar";
import { buildRoutine } from "./build-routine";
import { buildDailyPage } from "./build-daily-page";
import { parsePeopleGroups } from "./build-people-groups";
import { buildExcel } from "./build-excel";
import { buildPeoplePage } from "./build-people-page";

export interface ParsedData {
  items: readonly Item[];
  cases: readonly Case[];
  trash: readonly TrashEntry[];
  trashTitles: ReadonlyMap<string, string>;
  options: Options;
  bots: ReadonlySet<string>;
  normalize: (name: string) => string | null;
  caseOrderText: string | null;
  catalog: Catalog;
  routines: readonly RoutineGroup[];
  dailies: readonly Daily[];
  dayMarks: DayMarksDoc;
  routineOrderText: string | null;
  dailyOrderText: string | null;
  peopleLocalText: string | null;
  abbrOnly: ReadonlySet<string>;
  receiptsText: string | null;
  peopleMissing: boolean;
}

function textOf(snapshot: Snapshot, key: "pending" | "categories" | "catalog" | "trash" | "people" | "peopleLocal" | "botsSeed" | "caseOrder" | "routineOrder" | "dailyOrder" | "routine" | "daily" | "dayMarks" | "excelLocal" | "identity" | "peopleReceipts"): string | null {
  return snapshot.files[key]?.text ?? null;
}

function parsePending(text: string | null): { items: Item[]; cases: Case[] } {
  const items: Item[] = [];
  const cases: Case[] = [];
  if (text === null) return { items, cases };
  const parsed = parseTable(text, "pending");
  if (!parsed.ok) return { items, cases };
  for (const rec of parsed.value.records) {
    const r = parseItem(rec);
    if (!r.ok) continue;
    const v = r.value;
    if ("kind" in v) items.push(v);
    else cases.push(v);
  }
  return { items, cases };
}

function parseTrashEntries(text: string | null): readonly TrashEntry[] {
  if (text === null) return [];
  const parsed = parseTrash(text);
  if (!parsed.ok) return [];
  return parsed.value.entries;
}

function firstFieldText(rec: Readonly<Record<string, unknown>>, key: string): string {
  const raw = rec[key];
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    const first = raw[0];
    if (typeof first === "string") return first;
  }
  return "";
}
function recordTitle(rec: Readonly<Record<string, unknown>> | undefined): string {
  if (rec === undefined) return "";
  for (const key of ["标题", "事项", "小事项"]) {
    const text = firstFieldText(rec, key);
    if (text !== "") return text;
  }
  return "";
}

function trashTitles(entries: readonly TrashEntry[]): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const e of entries) {
    const recs = e.records;
    const first = recs === undefined ? undefined : Object.values(recs)[0];
    map.set(e.trashId, recordTitle(first));
  }
  return map;
}

function botNames(people: readonly Person[]): ReadonlySet<string> {
  const set = new Set<string>();
  for (const p of people) {
    if (!p.bot) continue;
    set.add(p.id); // 审合时改（A）：5.0.4 isBotTask332 按 id/name/别名 任一命中
    set.add(p.name);
    for (const a of p.aliases) set.add(a);
  }
  return set;
}

function parseRoutines(text: string | null): readonly RoutineGroup[] {
  const out: RoutineGroup[] = [];
  if (text === null) return out;
  const parsed = parseTable(text, "routine");
  if (!parsed.ok) return out;
  for (const rec of parsed.value.records) {
    const r = parseRoutine(rec);
    if (!r.ok) continue;
    out.push(r.value);
  }
  return out;
}

function parseDailies(
  text: string | null,
  pendingRecords: readonly Readonly<Record<string, unknown>>[],
): readonly Daily[] {
  const out: Daily[] = [];
  if (text === null) return out;
  const parsed = parseTable(text, "daily");
  if (!parsed.ok) return out;
  for (const rec of parsed.value.records) {
    const r = parseDaily(rec, pendingRecords);
    if (!r.ok) continue;
    out.push(r.value);
  }
  return out;
}

function pendingRecordsOf(text: string | null): readonly Readonly<Record<string, unknown>>[] {
  if (text === null) return [];
  const parsed = parseTable(text, "pending");
  if (!parsed.ok) return [];
  return parsed.value.records;
}

function parseDayMarks(text: string | null): DayMarksDoc {
  const empty: DayMarksDoc = { schema: "bigcase-day-marks/v1", seq: 1, marks: [] };
  if (text === null) return empty;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return empty;
  }
  if (typeof raw !== "object" || raw === null) return empty;
  const obj = raw as Record<string, unknown>;
  if (obj["schema"] !== "bigcase-day-marks/v1") return empty;
  const seq = typeof obj["seq"] === "number" ? obj["seq"] : 1;
  const marksRaw = obj["marks"];
  const marks = Array.isArray(marksRaw) ? (marksRaw as DayMarksDoc["marks"]) : [];
  return { schema: "bigcase-day-marks/v1", seq, marks };
}

export function parseSnapshot(snapshot: Snapshot, context: ProjectionContext): ParsedData {
  const { items, cases } = parsePending(textOf(snapshot, "pending"));
  const trash = parseTrashEntries(textOf(snapshot, "trash"));
  const catalog = createCatalogStore(textOf(snapshot, "categories"), textOf(snapshot, "catalog")).read();
  const peopleApi = createPeople(textOf(snapshot, "people"), textOf(snapshot, "botsSeed"), textOf(snapshot, "peopleLocal"), textOf(snapshot, "identity"));
  const people = peopleApi.read();
  // 0.0.7 补：选人用的分组只展开在用成员；分组本身仍保留停用者（人员页另读 people-local）。
  const activeIds = new Set(people.filter((p) => !p.inactive).map((p) => p.id));
  const peopleGroups = parsePeopleGroups(textOf(snapshot, "peopleLocal")).map((g) => ({ ...g, memberIds: g.memberIds.filter((id) => activeIds.has(id)) }));
  const options = buildOptions(catalog, people, cases, { ...context.options, peopleGroups }, context.revision);
  const routines = parseRoutines(textOf(snapshot, "routine"));
  const dailies = parseDailies(textOf(snapshot, "daily"), pendingRecordsOf(textOf(snapshot, "pending")));
  const dayMarks = parseDayMarks(textOf(snapshot, "dayMarks"));
  return {
    items,
    cases,
    trash,
    trashTitles: trashTitles(trash),
    options,
    bots: botNames(people),
    normalize: (name) => peopleApi.normalize(name),
    caseOrderText: textOf(snapshot, "caseOrder"),
    catalog,
    routines,
    dailies,
    dayMarks,
    routineOrderText: textOf(snapshot, "routineOrder"),
    dailyOrderText: textOf(snapshot, "dailyOrder"),
    peopleLocalText: textOf(snapshot, "peopleLocal"),
    abbrOnly: new Set(Object.keys(parseExcelLocal(textOf(snapshot, "excelLocal")).abbrOnly)),
    receiptsText: textOf(snapshot, "peopleReceipts"),
    peopleMissing: peopleApi.missing,
  };
}

/** 0.0.6 补：OptionsSpec.caseId 给了就按大事项收窄简称（该大事项的 + 共享 caseId=null 的）；caseId=null 只给共享简称；不给=全量。 */
function narrowAbbrs(data: ParsedData, spec: OptionsSpec): Options {
  if (spec.caseId === undefined) return data.options;
  const want = spec.caseId;
  const seen = new Set<string>();
  const abbrs: string[] = [];
  for (const a of data.catalog.abbrs) {
    if (a.caseId !== null && a.caseId !== want) continue;
    if (seen.has(a.name)) continue;
    seen.add(a.name);
    abbrs.push(a.name);
  }
  return { ...data.options, abbrs };
}

export function buildProjection(snapshot: Snapshot, context: ProjectionContext): Projection {
  const data = parseSnapshot(snapshot, context);
  const query: Store["query"] = ((spec: FlowSpec | TrashSpec | DoneSpec | StagesSpec | CatalogSpec | TodaySpec | CalendarSpec | RoutineSpec | DailyPageSpec | ExcelSpec | PeopleSpec | OptionsSpec) => {
    if (spec.view === "flow") return buildFlow(data, spec, context);
    if (spec.view === "trash") return buildTrash(data, spec, context);
    if (spec.view === "done") return buildDone(data, spec, context);
    if (spec.view === "stages") return buildStages(data, spec, context);
    if (spec.view === "catalog") return buildCatalog(data, spec, context.revision);
    if (spec.view === "today") return buildToday(data, spec, context);
    if (spec.view === "calendar") return buildCalendar(data, spec, context);
    if (spec.view === "routine") return buildRoutine(data, spec, context);
    if (spec.view === "daily") return buildDailyPage(data, spec, context);
    if (spec.view === "excel") return buildExcel(data, spec, context);
    if (spec.view === "people") return buildPeoplePage(data, context);
    const options = narrowAbbrs(data, spec as OptionsSpec);
    const res: OptionsResult = { view: "options", rows: [], counts: { visible: 0 }, options, revision: context.revision };
    return res;
  }) as Store["query"];
  return { query };
}
