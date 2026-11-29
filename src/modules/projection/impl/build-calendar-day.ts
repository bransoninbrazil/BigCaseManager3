import { colorKeyOf } from "../../catalog-store/contract";
import { sameActId, type DayMark, type DayMarksDoc } from "../../day-marks/contract";
import { ruleText } from "../../recurrence/contract";
import type { RoutineAct, RoutineGroup } from "../../schema/contract";
import type { CalendarDayList, CalendarFixedRow, CalendarRange, CalendarSpec, CaseRow, ItemRow } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import { buildCalendarCells, isBotOwners, localDayOnDeviceDay, occursOnDay, whoOfPeople } from "./build-calendar-cells";
import { caseMap, itemRowOf, stageCountsOf } from "./build-flow";
import type { ParsedData } from "./build-projection";

function markOn(doc: DayMarksDoc, table: "routine" | "daily", recordId: string, actId: string | null, date: string): DayMark | null {
  for (const m of doc.marks) {
    if (m.table === table && m.recordId === recordId && sameActId(m.actId, actId) && m.date === date) return m;
  }
  return null;
}

function routineTitle(group: RoutineGroup, act: RoutineAct): string {
  const body = act.action !== "" ? act.action : act.text;
  return `${group.name} › ${body}`;
}

function oneDayRange(day: string): CalendarRange {
  return { start: day, end: day, days: [day], weekCount: 1, weekStart: 7 };
}

function startOf(day: string): string | null {
  return day === "" ? null : day;
}

function deviceNowTime(context: ProjectionContext): string | null {
  if (context.now === undefined || context.formatLocal === undefined) return null;
  const zone = context.deviceTimeZone;
  if (zone === undefined || zone === "") return null;
  return context.formatLocal(context.now, zone, "time");
}

function nextTimeOf(fixed: readonly CalendarFixedRow[], day: string, today: string, context: ProjectionContext): string | null {
  const deviceZone = context.deviceTimeZone ?? "";
  const times: string[] = [];
  for (const row of fixed) {
    if (row.mark !== null || row.time === null) continue;
    const time = row.time;
    const actionZone = row.zone !== null && row.zone !== "" && row.zone !== "system" ? row.zone : deviceZone;
    let converted = time;
    if (actionZone !== "" && deviceZone !== "" && context.fromLocal !== undefined && context.formatLocal !== undefined) {
      const candidates: string[] = [];
      if (row.localDay !== null && row.localDay !== "") candidates.push(row.localDay);
      const y = Number(day.slice(0, 4));
      const mo = Number(day.slice(5, 7));
      const d = Number(day.slice(8, 10));
      for (const offset of [0, -1, 1]) {
        const utc = new Date(Date.UTC(y, mo - 1, d + offset));
        const pad = (n: number) => (n < 10 ? "0" : "") + String(n);
        const cand = `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
        if (!candidates.includes(cand)) candidates.push(cand);
      }
      for (const actionDay of candidates) {
        const local = context.fromLocal(actionDay, time, actionZone);
        if (!local.ok) continue;
        if (context.formatLocal(local.iso, deviceZone, "date") !== day) continue;
        converted = context.formatLocal(local.iso, deviceZone, "time");
        break;
      }
    }
    times.push(converted);
  }
  times.sort();
  if (day === today) {
    const nowTime = deviceNowTime(context);
    if (nowTime !== null) {
      const upcoming = times.filter((t) => t >= nowTime);
      return upcoming[0] ?? null;
    }
  }
  return times[0] ?? null;
}

function localDayOf(act: RoutineAct, day: string, context: ProjectionContext): string | null {
  return localDayOnDeviceDay(act, day, context);
}

/** 审合时改（A）：自写当天列表。上区给 ItemRow / CaseRow，下区带 ruleText、startDay。 */
export function buildCalendarDay(
  data: ParsedData,
  spec: CalendarSpec,
  context: ProjectionContext,
  day: string,
  today: string,
): CalendarDayList {
  const list = spec.list ?? "open";
  const cell = buildCalendarCells(data, spec, context, oneDayRange(day), today)[0];
  const cellItems = cell?.items ?? [];
  const casesById = caseMap(data.cases);
  const itemsById = new Map(data.items.map((it) => [it.recordId, it]));
  const keys = data.options.primaryColors;
  const revision = context.revision;
  const stageCounts = stageCountsOf(data.items);
  const nodes = data.catalog.nodes;

  const itemRows: { row: ItemRow; done: boolean }[] = [];
  const caseRows: { row: CaseRow; done: boolean }[] = [];
  for (const entry of cellItems) {
    if (entry.kind === "daily") continue;
    if (entry.kind === "大事项") {
      const kase = casesById.get(entry.recordId);
      if (kase === undefined) continue;
      caseRows.push({ row: { ...kase, revision, colorKey: colorKeyOf(keys, kase.primary, kase.secondary) }, done: entry.done });
      continue;
    }
    const item = itemsById.get(entry.recordId);
    if (item === undefined) continue;
    itemRows.push({ row: itemRowOf(item, casesById, revision, keys, nodes, stageCounts), done: entry.done });
  }

  const counts = {
    open: itemRows.filter((x) => !x.done).length + caseRows.filter((x) => !x.done).length,
    done: itemRows.filter((x) => x.done).length + caseRows.filter((x) => x.done).length,
  };
  const wantDone = list === "done";
  const items = (wantDone ? itemRows.filter((x) => x.done) : itemRows.filter((x) => !x.done)).map((x) => x.row);
  const cases = (wantDone ? caseRows.filter((x) => x.done) : caseRows.filter((x) => !x.done)).map((x) => x.row);
  const doneItems = list === "both" ? itemRows.filter((x) => x.done).map((x) => x.row) : undefined;
  const doneCases = list === "both" ? caseRows.filter((x) => x.done).map((x) => x.row) : undefined;

  const checkable = day === today;
  const fixed: CalendarFixedRow[] = [];
  const doneFixed: CalendarFixedRow[] = [];

  for (const group of data.routines) {
    for (const act of group.acts) {
      if (isBotOwners(act.owners, data.bots)) continue;
      if (spec.who !== "all" && whoOfPeople(act.owners, act.helpers, context.mine, data.normalize) !== spec.who) continue;
      if (!occursOnDay(act, day, context)) continue;
      const startDay = startOf(act.startDay);
      const row: CalendarFixedRow = {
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
        checkable,
        ruleText: ruleText(act.rule, startDay ?? undefined),
        startDay,
        localDay: localDayOf(act, day, context),
      };
      const mark = markOn(data.dayMarks, "routine", group.recordId, act.id, day);
      if (list === "open" || list === "both") {
        if (mark === null) fixed.push(row);
        else if (list === "both" && mark.kind === "done") doneFixed.push({ ...row, mark: "done" });
      } else if (mark !== null && mark.kind === "done") {
        fixed.push({ ...row, mark: "done" });
      }
    }
  }

  for (const daily of data.dailies) {
    if (daily.status === "已完成" || daily.status === "取消") continue;
    if (isBotOwners(daily.owners, data.bots)) continue;
    if (spec.who !== "all" && whoOfPeople(daily.owners, daily.helpers, context.mine, data.normalize) !== spec.who) continue;
    const row: CalendarFixedRow = {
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
      checkable,
      ruleText: "",
      startDay: null,
      localDay: null,
    };
    const mark = markOn(data.dayMarks, "daily", daily.recordId, null, day);
    if (list === "open" || list === "both") {
      if (mark === null) fixed.push(row);
      else if (list === "both" && mark.kind === "done") doneFixed.push({ ...row, mark: "done" });
    } else if (mark !== null && mark.kind === "done") {
      fixed.push({ ...row, mark: "done" });
    }
  }

  fixed.sort((a, b) => {
    const ta = a.time ?? "99:99";
    const tb = b.time ?? "99:99";
    if (ta !== tb) return ta < tb ? -1 : 1;
    if (a.title !== b.title) return a.title < b.title ? -1 : 1;
    return a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : 0;
  });

  doneFixed.sort((a, b) => {
    const ta = a.time ?? "99:99";
    const tb = b.time ?? "99:99";
    if (ta !== tb) return ta < tb ? -1 : 1;
    if (a.title !== b.title) return a.title < b.title ? -1 : 1;
    return a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : 0;
  });

  const result: CalendarDayList = { day, list, items, cases, fixed, nextTime: nextTimeOf(fixed, day, today, context), counts };
  if (list === "both") {
    result.doneItems = doneItems;
    result.doneCases = doneCases;
    result.doneFixed = doneFixed;
  }
  return result;
}
