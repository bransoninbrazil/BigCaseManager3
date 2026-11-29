import type { CalendarResult, CalendarSpec } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import { buildCalendarCells } from "./build-calendar-cells";
import { buildCalendarDay } from "./build-calendar-day";
import type { ParsedData } from "./build-projection";
import { todayOf } from "./build-today-items";
import { visibleRange } from "./calendar-grid";

/** 审合时改（A）：自写日历投影拼装。 */
export function buildCalendar(data: ParsedData, spec: CalendarSpec, context: ProjectionContext): CalendarResult {
  const today = todayOf(context);
  const range = visibleRange(spec.mode, spec.anchor);
  const allCells = buildCalendarCells(data, { ...spec, who: "all" }, context, range, today);
  let mine = 0;
  let others = 0;
  for (const cell of allCells) {
    for (const item of cell.items) {
      if (item.who === "mine") mine += 1;
      else others += 1;
    }
  }
  const cells = spec.who === "all" ? allCells : buildCalendarCells(data, spec, context, range, today);
  const visible = cells.reduce((n, cell) => n + cell.items.length, 0);
  const selectedDay = spec.selected !== undefined && spec.selected !== "" ? spec.selected : today;
  return {
    view: "calendar",
    today,
    mode: spec.mode,
    anchor: spec.anchor,
    range,
    cells,
    selected: buildCalendarDay(data, spec, context, selectedDay, today),
    counts: { visible, who: { mine, others, all: mine + others } },
    options: data.options,
    revision: context.revision,
  };
}
