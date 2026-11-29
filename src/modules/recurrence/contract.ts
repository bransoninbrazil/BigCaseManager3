/** 例行周期规则 → 发生日。纯函数，不碰文件。规则是归一化类型，不是磁盘原文。 */
export type CycleUnit = "day" | "week" | "month" | "year";
/** 星期几用 ISO：1=周一 … 7=周日（已定）。磁盘旧 kind「weekly_6」是 Python 周日，对应 ISO 7；解析以 cycle.weekdays 数组为准，本模块不解析磁盘 kind。 */
export type CycleRule =
  | { kind: "daily" }
  | { kind: "weekdays" }
  | { kind: "weekly"; weekdays: readonly number[] }
  | { kind: "every"; n: number; unit: CycleUnit }
  | { kind: "nthWorkday"; n: number }
  | { kind: "lastDayOfMonth" }
  | { kind: "nthWeekday"; n: number; weekday: number }
  | { kind: "once" };
export type ZonePref = "巴西" | "墨西哥" | "中国" | "越南" | "跟随系统";
export const DEFAULT_ZONE_PREF: ZonePref = "巴西";
export { ianaZone, occurrenceDays, nextDay, toDeviceDay } from "./impl/occurrence";
export { ruleText } from "./impl/rule-text";

/** 5.0.4 磁盘 cycle。写入必须用此形状，不要写内存键 nthWorkday / lastDayOfMonth。 */
export type DiskCycle =
  | { kind: "every"; every: number; unit: CycleUnit; weekdays?: readonly number[] }
  | { kind: "monthNthWorkday"; n: number }
  | { kind: "monthLastDay" }
  | { kind: "once" }
  | { kind: "legacy"; text: string };
export interface DiskAct {
  v: 330;
  id: string;
  kind: string;
  text: string;
  cycle: Exclude<DiskCycle, { kind: "legacy" }>;
  time: string | null;
  start: string;
  action: string;
  owners: readonly string[];
  helpers: readonly string[];
  person_ids?: { owners: readonly string[]; helpers: readonly string[] };
  tz: string;
}
export { fromDiskCycle, toDiskCycle, kindForCycle, textForAct, ruleFromLegacyKind } from "./impl/cycle-disk";
