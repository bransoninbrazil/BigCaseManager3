/** 审合时改（A）：底部例行·日常，以及今天已打卡行（进 done）。 */
import type { RoutineAct, RoutineGroup } from "../../schema/contract";
import { sameActId, type DayMark, type DayMarksDoc } from "../../day-marks/contract";
import { colorKeyOf, isPriorityCategory } from "../../catalog-store/contract";
import { occurrenceDays, toDeviceDay } from "../../recurrence/contract";
import type { TodayDoneRow, TodayFixedRow, TodaySpec } from "../../store/contract";
import type { TimezonePort } from "../../timezone/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { addCivilDays } from "./build-today-items";

function isBot(owners: readonly string[], bots: ReadonlySet<string>): boolean {
  return owners.length > 0 && owners.every((o) => bots.has(o));
}

function whoOf(
  owners: readonly string[],
  helpers: readonly string[],
  mine: ReadonlySet<string>,
  normalize: (n: string) => string | null,
): "mine" | "others" {
  if (mine.size === 0) return "others";
  const names = [...owners, ...helpers];
  if (names.length === 0) return "mine";
  for (const n of names) {
    if (mine.has(n)) return "mine";
    const norm = normalize(n);
    if (norm !== null && mine.has(norm)) return "mine";
  }
  return "others";
}

function matchesFilter(primary: string, secondary: string, spec: TodaySpec): boolean {
  if (spec.primary !== null && primary !== spec.primary) return false;
  if (spec.priority && !isPriorityCategory(primary, secondary)) return false;
  return true;
}

function matchesWho(
  owners: readonly string[],
  helpers: readonly string[],
  spec: TodaySpec,
  mine: ReadonlySet<string>,
  normalize: (n: string) => string | null,
): boolean {
  if (spec.who === "all") return true;
  return whoOf(owners, helpers, mine, normalize) === spec.who;
}

function markOn(doc: DayMarksDoc, table: "routine" | "daily", recordId: string, actId: string | null, date: string): DayMark | null {
  for (const m of doc.marks) {
    if (m.table === table && m.recordId === recordId && sameActId(m.actId, actId) && m.date === date) return m;
  }
  return null;
}

function clockOf(context: ProjectionContext): Pick<TimezonePort, "fromLocal" | "formatLocal"> | null {
  if (context.fromLocal === undefined || context.formatLocal === undefined) return null;
  return { fromLocal: context.fromLocal, formatLocal: context.formatLocal };
}

function occursToday(act: RoutineAct, today: string, context: ProjectionContext): boolean {
  const from = addCivilDays(today, -2);
  const to = addCivilDays(today, 2);
  const start = act.startDay === "" ? from : act.startDay;
  const days = occurrenceDays(act.rule, start, act.tz, from, to);
  const clock = clockOf(context);
  const deviceZone = context.deviceTimeZone ?? "";
  for (const actionDay of days) {
    const zone = act.tz === "" ? deviceZone : act.tz;
    const d = clock === null || deviceZone === ""
      ? actionDay
      : toDeviceDay(actionDay, act.time, zone, deviceZone, clock);
    if (d === today) return true;
  }
  return false;
}

function routineTitle(group: RoutineGroup, act: RoutineAct): string {
  const body = act.action !== "" ? act.action : act.text;
  return `${group.name} › ${body}`;
}

export interface TodayFixedPart {
  fixed: TodayFixedRow[];
  checkins: { day: string; row: TodayDoneRow }[];
}

function toCheckin(row: TodayFixedRow, mark: DayMark): { day: string; row: TodayDoneRow } {
  return {
    day: mark.date,
    row: { ...row, mark: "done", doneAt: mark.at, undoable: true, temp: false },
  };
}

export function buildTodayFixed(data: ParsedData, spec: TodaySpec, context: ProjectionContext, today: string): TodayFixedPart {
  const keys = data.options.primaryColors;
  const revision = context.revision;
  const fixed: TodayFixedRow[] = [];
  const checkins: { day: string; row: TodayDoneRow }[] = [];

  for (const group of data.routines) {
    if (!matchesFilter(group.primary, group.secondary, spec)) continue;
    for (const act of group.acts) {
      if (isBot(act.owners, data.bots)) continue;
      if (!matchesWho(act.owners, act.helpers, spec, context.mine, data.normalize)) continue;
      if (!occursToday(act, today, context)) continue;
      const row: TodayFixedRow = {
        rowId: act.id !== "" ? act.id : `${group.recordId}#${act.id}`,
        kind: "routine",
        recordId: group.recordId,
        actId: act.id,
        title: routineTitle(group, act),
        primary: group.primary,
        secondary: group.secondary,
        colorKey: colorKeyOf(keys, group.primary, group.secondary),
        owners: act.owners,
        time: act.time,
        zone: act.tz === "" ? null : act.tz,
        mark: null,
        revision,
      };
      const mark = markOn(data.dayMarks, "routine", group.recordId, act.id, today);
      if (mark === null) fixed.push(row);
      else if (mark.kind === "done") checkins.push(toCheckin(row, mark));
    }
  }

  for (const daily of data.dailies) {
    if (daily.status === "已完成" || daily.status === "取消") continue;
    if (!matchesFilter(daily.primary, daily.secondary, spec)) continue;
    if (isBot(daily.owners, data.bots)) continue;
    if (!matchesWho(daily.owners, daily.helpers, spec, context.mine, data.normalize)) continue;
    const row: TodayFixedRow = {
      rowId: daily.recordId,
      kind: "daily",
      recordId: daily.recordId,
      actId: null,
      title: daily.name,
      primary: daily.primary,
      secondary: daily.secondary,
      colorKey: colorKeyOf(keys, daily.primary, daily.secondary),
      owners: daily.owners,
      time: null,
      zone: null,
      mark: null,
      revision,
    };
    const mark = markOn(data.dayMarks, "daily", daily.recordId, null, today);
    if (mark === null) fixed.push(row);
    else if (mark.kind === "done") checkins.push(toCheckin(row, mark));
  }

  fixed.sort((a, b) => {
    const ta = a.time ?? "99:99";
    const tb = b.time ?? "99:99";
    if (ta !== tb) return ta < tb ? -1 : 1;
    if (a.title !== b.title) return a.title < b.title ? -1 : 1;
    return a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : 0;
  });
  return { fixed, checkins };
}
