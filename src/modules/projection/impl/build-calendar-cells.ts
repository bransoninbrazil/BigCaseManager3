import type { Case, Daily, Item, RoutineAct, RoutineGroup } from "../../schema/contract";
import type { TimezonePort } from "../../timezone/contract";
import { colorKeyOf } from "../../catalog-store/contract";
import { occurrenceDays, ruleText, toDeviceDay } from "../../recurrence/contract";
import type {
  CalendarCell,
  CalendarCellItem,
  CalendarRange,
  CalendarRoutineChip,
  CalendarSpec,
} from "../../store/contract";
import type { ProjectionContext } from "../contract";
import { caseMap, resolveLabels } from "./build-flow";
import type { ParsedData } from "./build-projection";
import { addCivilDays, dueDeviceDay } from "./build-today-items";

export function isBotOwners(owners: readonly string[], bots: ReadonlySet<string>): boolean {
  return owners.length > 0 && owners.every((o) => bots.has(o));
}

export function whoOfPeople(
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

function matchesWho(
  owners: readonly string[],
  helpers: readonly string[],
  spec: CalendarSpec,
  mine: ReadonlySet<string>,
  normalize: (n: string) => string | null,
): boolean {
  if (spec.who === "all") return true;
  return whoOfPeople(owners, helpers, mine, normalize) === spec.who;
}

function clockOf(context: ProjectionContext): Pick<TimezonePort, "fromLocal" | "formatLocal"> | null {
  if (context.fromLocal === undefined || context.formatLocal === undefined) return null;
  return { fromLocal: context.fromLocal, formatLocal: context.formatLocal };
}

function dueTime(due: string | null, context: ProjectionContext): string | null {
  if (due === null || due === "" || !due.includes("T")) return null;
  const zone = context.deviceTimeZone;
  if (context.formatLocal === undefined || zone === undefined || zone === "") return null;
  return context.formatLocal(due, zone, "time");
}

interface Staged {
  item: CalendarCellItem;
  createdAt: string;
}

function cmpStaged(a: Staged, b: Staged): number {
  if (a.item.done !== b.item.done) return a.item.done ? 1 : -1;
  const ta = a.item.time ?? "99:99";
  const tb = b.item.time ?? "99:99";
  if (ta !== tb) return ta < tb ? -1 : 1;
  if (a.item.title !== b.item.title) return a.item.title < b.item.title ? -1 : 1;
  return a.item.recordId < b.item.recordId ? -1 : a.item.recordId > b.item.recordId ? 1 : 0;
}

function dedupMonth(rows: readonly Staged[]): Staged[] {
  const best = new Map<string, Staged>();
  for (const row of rows) {
    const prev = best.get(row.item.title);
    if (prev === undefined) {
      best.set(row.item.title, row);
      continue;
    }
    const newer = row.createdAt > prev.createdAt
      || (row.createdAt === prev.createdAt && row.item.recordId > prev.item.recordId);
    const prefer = (!row.item.done && prev.item.done) || (row.item.done === prev.item.done && newer);
    if (prefer) best.set(row.item.title, row);
  }
  return [...best.values()];
}

function anchorMonth(anchor: string): string {
  return anchor.length >= 7 ? anchor.slice(0, 7) : anchor;
}

function itemRow(item: Item, cases: ReadonlyMap<string, Case>, data: ParsedData, context: ProjectionContext): CalendarCellItem {
  const labels = resolveLabels(item, cases);
  return {
    recordId: item.recordId,
    kind: item.kind,
    title: item.name,
    primary: labels.primary,
    secondary: labels.secondary,
    colorKey: colorKeyOf(data.options.primaryColors, labels.primary, labels.secondary),
    due: item.due,
    time: dueTime(item.due, context),
    done: item.status === "完成",
    owners: item.owners,
    who: whoOfPeople(item.owners, item.helpers, context.mine, data.normalize),
    revision: context.revision,
  };
}

function caseRow(kase: Case, data: ParsedData, context: ProjectionContext): CalendarCellItem {
  const due = kase.due ?? null;
  return {
    recordId: kase.caseId,
    kind: "大事项",
    title: kase.name,
    primary: kase.primary,
    secondary: kase.secondary,
    colorKey: colorKeyOf(data.options.primaryColors, kase.primary, kase.secondary),
    due,
    time: dueTime(due, context),
    done: kase.status === "完成",
    owners: kase.owners,
    who: whoOfPeople(kase.owners, [], context.mine, data.normalize),
    revision: context.revision,
  };
}

function dailyRow(daily: Daily, data: ParsedData, context: ProjectionContext): CalendarCellItem {
  return {
    recordId: daily.recordId,
    kind: "daily",
    title: daily.name,
    primary: daily.primary,
    secondary: daily.secondary,
    colorKey: colorKeyOf(data.options.primaryColors, daily.primary, daily.secondary),
    due: daily.due,
    time: null,
    done: false,
    owners: daily.owners,
    who: whoOfPeople(daily.owners, daily.helpers, context.mine, data.normalize),
    revision: context.revision,
  };
}

function routineTitle(group: RoutineGroup, act: RoutineAct): string {
  const body = act.action !== "" ? act.action : act.text;
  return `${group.name} › ${body}`;
}

export function occurrencePairs(act: RoutineAct, from: string, to: string, context: ProjectionContext): readonly { deviceDay: string; localDay: string }[] {
  const start = act.startDay === "" ? from : act.startDay;
  const days = occurrenceDays(act.rule, start, act.tz, from, to);
  const clock = clockOf(context);
  const deviceZone = context.deviceTimeZone ?? "";
  const out: { deviceDay: string; localDay: string }[] = [];
  for (const actionDay of days) {
    const zone = act.tz === "" ? deviceZone : act.tz;
    const d = clock === null || deviceZone === ""
      ? actionDay
      : toDeviceDay(actionDay, act.time, zone, deviceZone, clock);
    out.push({ deviceDay: d, localDay: actionDay });
  }
  return out;
}

export function occurrenceDeviceDays(act: RoutineAct, from: string, to: string, context: ProjectionContext): readonly string[] {
  return occurrencePairs(act, from, to, context).map((p) => p.deviceDay);
}

/** 某设备日格子上，该动作的动作时区当地发生日。 */
export function localDayOnDeviceDay(act: RoutineAct, deviceDay: string, context: ProjectionContext): string | null {
  const from = addCivilDays(deviceDay, -2);
  const to = addCivilDays(deviceDay, 2);
  for (const pair of occurrencePairs(act, from, to, context)) {
    if (pair.deviceDay === deviceDay) return pair.localDay;
  }
  return null;
}

export function occursOnDay(act: RoutineAct, day: string, context: ProjectionContext): boolean {
  const from = addCivilDays(day, -2);
  const to = addCivilDays(day, 2);
  return occurrenceDeviceDays(act, from, to, context).includes(day);
}

function pushItem(byDay: Map<string, Staged[]>, day: string, staged: Staged): void {
  const bucket = byDay.get(day);
  if (bucket !== undefined) bucket.push(staged);
}

/** 审合时改（A）：自写格子事项、日常计划完成日、例行圆点。 */
export function buildCalendarCells(
  data: ParsedData,
  spec: CalendarSpec,
  context: ProjectionContext,
  range: CalendarRange,
  _today: string,
): CalendarCell[] {
  const month = anchorMonth(spec.anchor);
  const cases = caseMap(data.cases);
  const byDay = new Map<string, Staged[]>();
  const routinesByDay = new Map<string, CalendarRoutineChip[]>();
  for (const day of range.days) {
    byDay.set(day, []);
    routinesByDay.set(day, []);
  }

  for (const item of data.items) {
    if (item.archived || item.status === "取消") continue;
    if (item.due === null || item.due === "") continue;
    if (isBotOwners(item.owners, data.bots)) continue;
    if (!matchesWho(item.owners, item.helpers, spec, context.mine, data.normalize)) continue;
    const day = dueDeviceDay(item.due, context);
    if (day === null) continue;
    pushItem(byDay, day, { item: itemRow(item, cases, data, context), createdAt: item.createdAt ?? "" });
  }

  for (const kase of data.cases) {
    if (kase.archived || kase.status === "取消") continue;
    const due = kase.due ?? null;
    if (due === null || due === "") continue;
    if (isBotOwners(kase.owners, data.bots)) continue;
    if (!matchesWho(kase.owners, [], spec, context.mine, data.normalize)) continue;
    const day = dueDeviceDay(due, context);
    if (day === null) continue;
    pushItem(byDay, day, { item: caseRow(kase, data, context), createdAt: "" });
  }

  for (const daily of data.dailies) {
    if (daily.status === "已完成" || daily.status === "取消") continue;
    if (daily.due === null || daily.due === "") continue;
    if (isBotOwners(daily.owners, data.bots)) continue;
    if (!matchesWho(daily.owners, daily.helpers, spec, context.mine, data.normalize)) continue;
    pushItem(byDay, daily.due.slice(0, 10), { item: dailyRow(daily, data, context), createdAt: "" });
  }

  const from = addCivilDays(range.start, -2);
  const to = addCivilDays(range.end, 2);
  for (const group of data.routines) {
    for (const act of group.acts) {
      if (isBotOwners(act.owners, data.bots)) continue;
      if (!matchesWho(act.owners, act.helpers, spec, context.mine, data.normalize)) continue;
      const chip: CalendarRoutineChip = {
        rowId: act.id !== "" ? act.id : `${group.recordId}#${act.id}`,
        recordId: group.recordId,
        actId: act.id,
        title: routineTitle(group, act),
        time: act.time,
        zone: act.tz === "" ? null : act.tz,
        startDay: act.startDay === "" ? null : act.startDay,
        localDay: "", // 0.0.5 桩，实现见 a-005-17
        rule: act.rule,
        ruleText: ruleText(act.rule, act.startDay === "" ? undefined : act.startDay),
        owners: act.owners,
        primary: group.primary,
        secondary: group.secondary,
        colorKey: colorKeyOf(data.options.primaryColors, group.primary, group.secondary),
      };
      const seen = new Set<string>();
      for (const pair of occurrencePairs(act, from, to, context)) {
        if (seen.has(pair.deviceDay)) continue;
        seen.add(pair.deviceDay);
        const bucket = routinesByDay.get(pair.deviceDay);
        if (bucket !== undefined) bucket.push({ ...chip, localDay: pair.localDay });
      }
    }
  }

  return range.days.map((day) => {
    let staged = byDay.get(day) ?? [];
    if (spec.mode === "month") staged = dedupMonth(staged);
    staged.sort(cmpStaged);
    const routines = [...(routinesByDay.get(day) ?? [])];
    routines.sort((a, b) => {
      const ta = a.time ?? "99:99";
      const tb = b.time ?? "99:99";
      if (ta !== tb) return ta < tb ? -1 : 1;
      if (a.title !== b.title) return a.title < b.title ? -1 : 1;
      return a.actId < b.actId ? -1 : a.actId > b.actId ? 1 : 0;
    });
    return {
      day,
      inMonth: spec.mode === "week" ? true : day.startsWith(month),
      items: staged.map((s) => s.item),
      routineDot: routines.length > 0,
      routineCount: routines.length,
      routines,
    };
  });
}
