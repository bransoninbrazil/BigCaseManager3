import { colorKeyOf } from "../../catalog-store/contract";
import { nextDay, ruleText } from "../../recurrence/contract";
import type { RoutineAct, RoutineGroup } from "../../schema/contract";
import type { RoutineActRow, RoutineGroupRow, RoutineResult, RoutineSpec } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { todayOf } from "./build-today-items";

function parseIds(text: string | null): string[] {
  if (text === null || text === "") return [];
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return [];
    const ids = (raw as { ids?: unknown }).ids;
    if (!Array.isArray(ids)) return [];
    return ids.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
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

function actionToday(act: RoutineAct, context: ProjectionContext): string {
  const deviceToday = todayOf(context);
  const zone = act.tz !== "" && act.tz !== "system" ? act.tz : (context.deviceTimeZone ?? "");
  if (zone === "" || context.formatLocal === undefined || context.now === undefined) return deviceToday;
  return context.formatLocal(context.now, zone, "date");
}

function actRow(group: RoutineGroup, act: RoutineAct, data: ParsedData, context: ProjectionContext): RoutineActRow {
  const startDay = act.startDay;
  const zone = act.tz === "" || act.tz === "system" ? null : act.tz;
  const fromDay = actionToday(act, context);
  const next = fromDay === "" ? null : nextDay(act.rule, startDay === "" ? fromDay : startDay, act.tz, fromDay);
  return {
    rowId: act.id,
    recordId: group.recordId,
    actId: act.id,
    title: act.action,
    text: act.text,
    rule: act.rule,
    ruleText: ruleText(act.rule, startDay === "" ? undefined : startDay),
    time: act.time,
    zone,
    tz: act.tz,
    startDay,
    nextDay: next,
    owners: act.owners,
    helpers: act.helpers,
    ownerIds: act.ownerIds,
    helperIds: act.helperIds,
    readOnly: false,
    primary: group.primary,
    secondary: group.secondary,
    colorKey: colorKeyOf(data.options.primaryColors, group.primary, group.secondary),
    revision: context.revision,
  };
}

/** query { view: "routine" }：按组汇总，空组保留，机器人可见，下次触发含今天。 */
export function buildRoutine(data: ParsedData, spec: RoutineSpec, context: ProjectionContext): RoutineResult {
  const byId = new Map(data.routines.map((g) => [g.recordId, g]));
  const orderedIds = orderBy([...byId.keys()], parseIds(data.routineOrderText));
  const groups: RoutineGroupRow[] = [];
  for (const id of orderedIds) {
    const group = byId.get(id);
    if (group === undefined) continue;
    if (spec.primary !== null && group.primary !== spec.primary) continue;
    const acts = group.acts.map((act) => actRow(group, act, data, context));
    groups.push({
      recordId: group.recordId,
      name: group.name,
      note: group.note,
      primary: group.primary,
      secondary: group.secondary,
      colorKey: colorKeyOf(data.options.primaryColors, group.primary, group.secondary),
      actCount: acts.length,
      acts,
      revision: context.revision,
    });
  }
  const acts = groups.reduce((n, g) => n + g.acts.length, 0);
  return {
    view: "routine",
    groups,
    counts: { visible: acts, groups: groups.length, acts },
    options: data.options,
    revision: context.revision,
  };
}
