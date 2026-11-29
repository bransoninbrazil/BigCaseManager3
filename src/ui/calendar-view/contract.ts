// L0 日历网格：月/周、格子拉长、比例档位。只依赖 react。
export type CalendarMode = "month" | "week";
export type CalendarScale = "max" | "80";
/** day = YYYY-MM-DD；weekday 0=周日…6=周六；inMonth 周视图恒为 true。 */
export interface CalendarDay { day: string; inMonth: boolean; isToday: boolean; weekday: number }
export { CALENDAR_FOLD_AT, CALENDAR_SCROLL_AT, WEEKDAY_LABELS } from "./impl/constants";
export { addDays, weekdayOf, monthWeeks, weekOf, visibleRange, shiftAnchor, rangeTitle } from "./impl/grid";
export { CalendarGrid } from "./impl/CalendarGrid";
export type { CalendarGridProps } from "./impl/CalendarGrid";
