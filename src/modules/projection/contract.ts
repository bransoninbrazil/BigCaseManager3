import type { Snapshot } from "../repo/contract";
import type { Store, Options } from "../store/contract";
import type { TimezonePort } from "../timezone/contract";
export interface ProjectionContext {
  mine: ReadonlySet<string>; options: Options; revision: number;
  /** 0.0.2（a-002-19）：带偏移 ISO → 设备系统时区 YYYY-MM-DD（store 用 clock.formatLocal 注入）；缺省取 ISO 前 10 位。 */
  dayOf?: (iso: string) => string;
  /** 0.0.3 当下清单：设备今天 YYYY-MM-DD；store / 测试 helper 注入。 */
  today?: string;
  deviceTimeZone?: string;
  fromLocal?: TimezonePort["fromLocal"];
  formatLocal?: TimezonePort["formatLocal"];
  /** 0.0.4：当前时刻 ISO，供日历 nextTime 判断「今天只取此刻之后」。store / 测试 helper 注入。 */
  now?: string;
}
export interface Projection { query: Store["query"] }
export type BuildProjection = (snapshot: Snapshot, context: ProjectionContext) => Projection;
export { buildProjection } from "./impl/build-projection";
export { buildToday } from "./impl/build-today";
export { buildCalendar } from "./impl/build-calendar";
export { visibleRange } from "./impl/calendar-grid";
export { buildRoutine } from "./impl/build-routine";
export { buildDailyPage } from "./impl/build-daily-page";
export { parsePeopleGroups } from "./impl/build-people-groups";
export { buildExcel } from "./impl/build-excel";
