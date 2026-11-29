import type { ExcelCol } from "./contract";
/** 0.0.2 视图偏好编解码（纯函数；存哪由界面层定，数据层不碰存储）。a-002-25 待实现。 */
type Who = "mine" | "others" | "all";
export interface TodayPrefs {
  primary: string | null; priority: boolean; who: Who; bottomOpen: boolean;
}
export interface CalendarPrefs {
  who: Who; mode: "month" | "week"; scale: "max" | "80"; bottomOpen: boolean;
}
export interface RoutinePrefs { primary: string | null }
export interface DailyPrefs { primary: string | null; status: "open" | "done" | "all" }
/** 0.0.6 Excel 表格偏好；不升 v。primary/priority 不进此对象。实现见 a-006-01。 */
export interface ExcelPrefs {
  who: "all" | "mine" | "others";
  status: "open" | "done" | "all";
  search: string;
  sort: { col: ExcelCol; dir: "asc" | "desc" } | null;
  filters: Partial<Record<ExcelCol, readonly string[]>>;
}
export interface ViewPrefs {
  v: 1;
  flow: { primary: string | null; priority: boolean; who: Who; status: "open" | "done" | "all"; secondary: string | null; owner?: string | null };
  done: { primary: string | null; priority: boolean; who: Who };
  tab: string | null;
  /** 0.0.3 当下清单；实现后 decode 总是补上，可改为必填。键名与页签/view 一致用 today。 */
  today?: TodayPrefs;
  /** 0.0.4 日历；实现后 decode 总是补上，可改为必填。键名与页签/view 一致用 calendar。不升 v。 */
  calendar?: CalendarPrefs;
  /** 0.0.5 例行页；不升 v。 */
  routine?: RoutinePrefs;
  /** 0.0.5 日常页；不升 v。 */
  daily?: DailyPrefs;
  /** 0.0.6 Excel 表格；不升 v。缺省时 decode 应补默认（a-006-01）。 */
  excel?: ExcelPrefs;
}
export const DEFAULT_PREFS: ViewPrefs = Object.freeze({
  v: 1,
  flow: Object.freeze({ primary: null, priority: false, who: "all", status: "open", secondary: null }),
  done: Object.freeze({ primary: null, priority: false, who: "all" }),
  tab: null,
  today: Object.freeze({ primary: null, priority: false, who: "all", bottomOpen: true }),
  calendar: Object.freeze({ who: "all", mode: "month", scale: "max", bottomOpen: true }),
  routine: Object.freeze({ primary: null }),
  daily: Object.freeze({ primary: null, status: "open" }),
  excel: Object.freeze({ who: "all", status: "open", search: "", sort: null, filters: {} }),
}) as ViewPrefs;
const WHO_VALUES: readonly Who[] = ["mine", "others", "all"];
const STATUS_VALUES: readonly ("open" | "done" | "all")[] = ["open", "done", "all"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const EXCEL_COLS: readonly ExcelCol[] = [
  "kind", "primary", "secondary", "caseName", "short", "work",
  "target", "rhythm", "due", "status", "note", "owners", "helpers",
];

function pickString(value: unknown, fallback: string | null): string | null {
  return typeof value === "string" ? value : fallback;
}

function pickBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function pickWho(value: unknown, fallback: Who): Who {
  return typeof value === "string" && (WHO_VALUES as readonly string[]).includes(value) ? (value as Who) : fallback;
}

function pickStatus(value: unknown, fallback: "open" | "done" | "all"): "open" | "done" | "all" {
  return typeof value === "string" && (STATUS_VALUES as readonly string[]).includes(value)
    ? (value as "open" | "done" | "all")
    : fallback;
}

function decodeFlow(raw: unknown): ViewPrefs["flow"] {
  const base = DEFAULT_PREFS.flow;
  if (!isRecord(raw)) return { ...base };
  return {
    primary: pickString(raw["primary"], base.primary),
    priority: pickBool(raw["priority"], base.priority),
    who: pickWho(raw["who"], base.who),
    status: pickStatus(raw["status"], base.status),
    secondary: pickString(raw["secondary"], base.secondary),
    ...(typeof raw["owner"] === "string" || raw["owner"] === null ? { owner: raw["owner"] as string | null } : {}),
  };
}

function decodeDone(raw: unknown): ViewPrefs["done"] {
  const base = DEFAULT_PREFS.done;
  if (!isRecord(raw)) return { ...base };
  return {
    primary: pickString(raw["primary"], base.primary),
    priority: pickBool(raw["priority"], base.priority),
    who: pickWho(raw["who"], base.who),
  };
}

function decodeToday(raw: unknown): TodayPrefs {
  const base = DEFAULT_PREFS.today as TodayPrefs;
  if (!isRecord(raw)) return { ...base };
  return {
    primary: pickString(raw["primary"], base.primary),
    priority: pickBool(raw["priority"], base.priority),
    who: pickWho(raw["who"], base.who),
    bottomOpen: pickBool(raw["bottomOpen"], base.bottomOpen),
  };
}

function decodeCalendar(raw: unknown): CalendarPrefs {
  const base = DEFAULT_PREFS.calendar as CalendarPrefs;
  if (!isRecord(raw)) return { ...base };
  return {
    who: pickWho(raw["who"], base.who),
    mode: raw["mode"] === "month" || raw["mode"] === "week" ? raw["mode"] : base.mode,
    scale: raw["scale"] === "max" || raw["scale"] === "80" ? raw["scale"] : base.scale,
    bottomOpen: pickBool(raw["bottomOpen"], base.bottomOpen),
  };
}

function decodeRoutine(raw: unknown): RoutinePrefs {
  const base = DEFAULT_PREFS.routine as RoutinePrefs;
  if (!isRecord(raw)) return { ...base };
  return {
    primary: pickString(raw["primary"], base.primary),
  };
}

function decodeDaily(raw: unknown): DailyPrefs {
  const base = DEFAULT_PREFS.daily as DailyPrefs;
  if (!isRecord(raw)) return { ...base };
  return {
    primary: pickString(raw["primary"], base.primary),
    status: pickStatus(raw["status"], base.status),
  };
}

function isExcelCol(value: unknown): value is ExcelCol {
  return typeof value === "string" && (EXCEL_COLS as readonly string[]).includes(value);
}

function decodeExcelSort(raw: unknown): ExcelPrefs["sort"] {
  if (!isRecord(raw)) return null;
  const col = raw["col"];
  const dir = raw["dir"];
  if (!isExcelCol(col)) return null;
  if (dir !== "asc" && dir !== "desc") return null;
  return { col, dir };
}

function decodeExcelFilters(raw: unknown): ExcelPrefs["filters"] {
  const out: Partial<Record<ExcelCol, readonly string[]>> = {};
  if (!isRecord(raw)) return out;
  for (const key of Object.keys(raw)) {
    if (!isExcelCol(key)) continue;
    const value = raw[key];
    if (!Array.isArray(value)) continue;
    if (!value.every((v) => typeof v === "string")) continue;
    out[key] = value as string[];
  }
  return out;
}

function decodeExcel(raw: unknown): ExcelPrefs {
  const base = DEFAULT_PREFS.excel as ExcelPrefs;
  if (!isRecord(raw)) {
    return { who: base.who, status: base.status, search: base.search, sort: base.sort, filters: {} };
  }
  return {
    who: pickWho(raw["who"], base.who),
    status: pickStatus(raw["status"], base.status),
    search: pickString(raw["search"], base.search) as string,
    sort: decodeExcelSort(raw["sort"]),
    filters: decodeExcelFilters(raw["filters"]),
  };
}

function cloneDefaults(): ViewPrefs {
  return {
    v: 1,
    flow: { ...DEFAULT_PREFS.flow },
    done: { ...DEFAULT_PREFS.done },
    tab: DEFAULT_PREFS.tab,
    today: { ...(DEFAULT_PREFS.today as TodayPrefs) },
    calendar: { ...(DEFAULT_PREFS.calendar as CalendarPrefs) },
    routine: { ...(DEFAULT_PREFS.routine as RoutinePrefs) },
    daily: { ...(DEFAULT_PREFS.daily as DailyPrefs) },
    excel: { ...(DEFAULT_PREFS.excel as ExcelPrefs), filters: {} },
  };
}

/** 坏值/旧版本逐项回默认，不抛。 */
export function decodePrefs(raw: unknown): ViewPrefs {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return cloneDefaults();
    }
  }
  if (!isRecord(value)) return cloneDefaults();
  if (value["v"] !== 1) return cloneDefaults();
  return {
    v: 1,
    flow: decodeFlow(value["flow"]),
    done: decodeDone(value["done"]),
    tab: pickString(value["tab"], DEFAULT_PREFS.tab),
    today: decodeToday(value["today"]),
    calendar: decodeCalendar(value["calendar"]),
    routine: decodeRoutine(value["routine"]),
    daily: decodeDaily(value["daily"]),
    excel: decodeExcel(value["excel"]),
  };
}

export function encodePrefs(p: ViewPrefs): string {
  return JSON.stringify({
    v: 1,
    flow: {
      primary: p.flow.primary,
      priority: p.flow.priority,
      who: p.flow.who,
      status: p.flow.status,
      secondary: p.flow.secondary,
      ...(p.flow.owner !== undefined ? { owner: p.flow.owner } : {}),
    },
    done: { primary: p.done.primary, priority: p.done.priority, who: p.done.who },
    tab: p.tab,
    today: {
      primary: (p.today as TodayPrefs).primary,
      priority: (p.today as TodayPrefs).priority,
      who: (p.today as TodayPrefs).who,
      bottomOpen: (p.today as TodayPrefs).bottomOpen,
    },
    calendar: {
      who: (p.calendar ?? (DEFAULT_PREFS.calendar as CalendarPrefs)).who,
      mode: (p.calendar ?? (DEFAULT_PREFS.calendar as CalendarPrefs)).mode,
      scale: (p.calendar ?? (DEFAULT_PREFS.calendar as CalendarPrefs)).scale,
      bottomOpen: (p.calendar ?? (DEFAULT_PREFS.calendar as CalendarPrefs)).bottomOpen,
    },
    routine: {
      primary: (p.routine ?? (DEFAULT_PREFS.routine as RoutinePrefs)).primary,
    },
    daily: {
      primary: (p.daily ?? (DEFAULT_PREFS.daily as DailyPrefs)).primary,
      status: (p.daily ?? (DEFAULT_PREFS.daily as DailyPrefs)).status,
    },
    excel: {
      who: (p.excel ?? (DEFAULT_PREFS.excel as ExcelPrefs)).who,
      status: (p.excel ?? (DEFAULT_PREFS.excel as ExcelPrefs)).status,
      search: (p.excel ?? (DEFAULT_PREFS.excel as ExcelPrefs)).search,
      sort: (p.excel ?? (DEFAULT_PREFS.excel as ExcelPrefs)).sort,
      filters: (p.excel ?? (DEFAULT_PREFS.excel as ExcelPrefs)).filters,
    },
  });
}
