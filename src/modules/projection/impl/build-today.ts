/** 审合时改（A）：按 data-api-003 TodayResult 拼装当下清单。 */
import type { DoneDay, DoneRow, TodayDoneDay, TodayDoneRow, TodayResult, TodaySpec } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { buildDone } from "./build-done";
import { buildTodayFixed } from "./build-today-fixed";
import { buildTodayItems, todayOf } from "./build-today-items";

function asItemDone(row: DoneRow): TodayDoneRow {
  const { kind: _ignored, ...rest } = row;
  return { ...rest, kind: "item" };
}

function compareDesc(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

function mergeDone(itemDays: readonly DoneDay[], checkins: readonly { day: string; row: TodayDoneRow }[]): TodayDoneDay[] {
  const map = new Map<string, TodayDoneRow[]>();
  for (const d of itemDays) {
    map.set(d.day, d.rows.map(asItemDone));
  }
  for (const c of checkins) {
    const cur = map.get(c.day);
    if (cur === undefined) map.set(c.day, [c.row]);
    else cur.push(c.row);
  }
  const days = [...map.keys()];
  days.sort((a, b) => {
    if (a === "") return 1;
    if (b === "") return -1;
    return compareDesc(a, b);
  });
  return days.map((day) => {
    const rows = (map.get(day) ?? []).slice();
    rows.sort((a, b) => compareDesc(a.doneAt ?? "", b.doneAt ?? ""));
    return { day, rows };
  });
}

export function buildToday(data: ParsedData, spec: TodaySpec, context: ProjectionContext): TodayResult {
  const today = todayOf(context);
  const items = buildTodayItems(data, spec, context, today);
  const part = buildTodayFixed(data, spec, context, today);
  const itemDone = buildDone(data, { view: "done", primary: spec.primary, priority: spec.priority, who: spec.who }, context);
  const done = mergeDone(itemDone.days, part.checkins);
  const doneCount = done.reduce((n, d) => n + d.rows.length, 0);
  return {
    view: "today",
    day: today,
    cards: items.cards,
    undated: items.undated,
    fixed: part.fixed,
    done,
    counts: {
      visible: items.cards.reduce((n, c) => n + c.count, 0),
      who: items.who,
      undated: items.undated.count,
      fixed: part.fixed.length,
      done: doneCount,
      botsHidden: items.botsHidden,
    },
    options: data.options,
    revision: context.revision,
  };
}
