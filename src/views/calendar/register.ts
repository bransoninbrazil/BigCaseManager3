import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import { CalendarView } from "./CalendarView";
import { createCalendarPrefs, type CalendarPrefsStorage } from "./calendar-prefs";

/** storage 给了就记住筛选、比例、月/周、下区收起（等 A 的 ViewPrefs.calendar 接上后由 main 传入）。 */
export function createCalendarView(storage?: CalendarPrefsStorage): ViewDef {
  const prefs = createCalendarPrefs(storage);
  return {
    id: "calendar",
    title: "日历",
    slot: "tab",
    order: 30,
    render() {
      return createElement(CalendarView, { prefs });
    },
  };
}

export const calendarView: ViewDef = createCalendarView();
