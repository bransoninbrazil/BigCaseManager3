import type { CycleRule, ZonePref } from "../contract";
import type { TimezonePort } from "../../timezone/contract";

const ZONE_BY_PREF: Readonly<Record<Exclude<ZonePref, "跟随系统">, string>> = {
  巴西: "America/Sao_Paulo",
  墨西哥: "America/Mexico_City",
  中国: "Asia/Shanghai",
  越南: "Asia/Ho_Chi_Minh",
};

export function ianaZone(pref: ZonePref, deviceTimeZone: string): string {
  if (pref === "跟随系统") return deviceTimeZone;
  return ZONE_BY_PREF[pref];
}

// ---- 日历日算术（纯整数，不碰时区/Intl） ----

function parseDay(day: string): { y: number; m: number; d: number } {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  return { y, m, d };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatDay(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;
}

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  switch (m) {
    case 2:
      return isLeap(y) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/** 公历日 → 自 1970-01-01 起的天数（可为负）。 */
function toEpochDay(y: number, m: number, d: number): number {
  // Howard Hinnant 的 days_from_civil
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function fromEpochDay(epoch: number): { y: number; m: number; d: number } {
  const z = epoch + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: m <= 2 ? y + 1 : y, m, d };
}

function dayToEpoch(day: string): number {
  const { y, m, d } = parseDay(day);
  return toEpochDay(y, m, d);
}

function epochToDay(epoch: number): string {
  const { y, m, d } = fromEpochDay(epoch);
  return formatDay(y, m, d);
}

/** ISO 星期：1=周一 … 7=周日。1970-01-01 是周四（=4）。 */
function isoWeekday(epoch: number): number {
  const w = ((epoch + 3) % 7 + 7) % 7; // 0=周一 … 6=周日
  return w + 1;
}

function isWorkday(epoch: number): boolean {
  return isoWeekday(epoch) <= 5;
}

function addDays(day: string, n: number): string {
  return epochToDay(dayToEpoch(day) + n);
}

function clampDayOfMonth(y: number, m: number, d: number): string {
  const dim = daysInMonth(y, m);
  return formatDay(y, m, Math.min(d, dim));
}

function addMonthsClamped(day: string, months: number): string {
  const { y, m, d } = parseDay(day);
  const total = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12 + 12) % 12 + 1;
  return clampDayOfMonth(ny, nm, d);
}

function addYearsClamped(day: string, years: number): string {
  const { y, m, d } = parseDay(day);
  return clampDayOfMonth(y + years, m, d);
}

// ---- 规则命中判定 ----

function nthWorkdayOfMonth(y: number, m: number, n: number): string | null {
  const dim = daysInMonth(y, m);
  let count = 0;
  for (let d = 1; d <= dim; d += 1) {
    if (isWorkday(toEpochDay(y, m, d))) {
      count += 1;
      if (count === n) return formatDay(y, m, d);
    }
  }
  return null;
}

function nthWeekdayOfMonth(y: number, m: number, n: number, weekday: number): string | null {
  const dim = daysInMonth(y, m);
  let count = 0;
  for (let d = 1; d <= dim; d += 1) {
    if (isoWeekday(toEpochDay(y, m, d)) === weekday) {
      count += 1;
      if (count === n) return formatDay(y, m, d);
    }
  }
  return null;
}

function lastDayOfMonth(y: number, m: number): string {
  return formatDay(y, m, daysInMonth(y, m));
}

/** 规则在给定日是否命中（不含 startDay 之前的过滤）。 */
function matchesOn(rule: CycleRule, startDay: string, day: string): boolean {
  if (day < startDay) return false;
  const epoch = dayToEpoch(day);
  const startEpoch = dayToEpoch(startDay);
  switch (rule.kind) {
    case "daily":
      return true;
    case "weekdays":
      return isWorkday(epoch);
    case "weekly":
      return rule.weekdays.includes(isoWeekday(epoch));
    case "every": {
      const n = rule.n;
      if (!Number.isFinite(n) || n < 1) return false;
      if (rule.unit === "day") {
        return (epoch - startEpoch) % n === 0;
      }
      if (rule.unit === "week") {
        const diff = epoch - startEpoch;
        return diff % (7 * n) === 0;
      }
      if (rule.unit === "month") {
        const s = parseDay(startDay);
        const c = parseDay(day);
        const months = (c.y * 12 + (c.m - 1)) - (s.y * 12 + (s.m - 1));
        if (months < 0 || months % n !== 0) return false;
        return day === clampDayOfMonth(c.y, c.m, s.d);
      }
      // year
      const s = parseDay(startDay);
      const c = parseDay(day);
      const years = c.y - s.y;
      if (years < 0 || years % n !== 0) return false;
      return day === clampDayOfMonth(c.y, c.m, s.d);
    }
    case "nthWorkday": {
      const { y, m } = parseDay(day);
      return nthWorkdayOfMonth(y, m, rule.n) === day;
    }
    case "lastDayOfMonth": {
      const { y, m } = parseDay(day);
      return lastDayOfMonth(y, m) === day;
    }
    case "nthWeekday": {
      const { y, m } = parseDay(day);
      return nthWeekdayOfMonth(y, m, rule.n, rule.weekday) === day;
    }
    case "once":
      return day === startDay;
    default:
      return false;
  }
}

export function occurrenceDays(
  rule: CycleRule,
  startDay: string,
  _zone: string,
  rangeStart: string,
  rangeEnd: string,
): readonly string[] {
  const from = rangeStart > startDay ? rangeStart : startDay;
  if (from > rangeEnd) return [];
  const out: string[] = [];
  const startEpoch = dayToEpoch(from);
  const endEpoch = dayToEpoch(rangeEnd);
  for (let e = startEpoch; e <= endEpoch; e += 1) {
    const day = epochToDay(e);
    if (matchesOn(rule, startDay, day)) out.push(day);
  }
  return out;
}

export function nextDay(
  rule: CycleRule,
  startDay: string,
  _zone: string,
  fromDay: string,
  horizonYears?: number,
): string | null {
  const years = horizonYears === undefined ? 5 : horizonYears;
  const from = fromDay > startDay ? fromDay : startDay;
  const horizonEnd = years <= 0 ? fromDay : addYearsClamped(fromDay, years);
  const end = horizonEnd > from ? horizonEnd : from;
  const startEpoch = dayToEpoch(from);
  const endEpoch = dayToEpoch(end);
  for (let e = startEpoch; e <= endEpoch; e += 1) {
    const day = epochToDay(e);
    if (matchesOn(rule, startDay, day)) return day;
  }
  return null;
}

/** 动作时区下的发生日+时刻 → 设备时区当地日。time 为 null 时不换算，返回 actionDay 原样。 */
export function toDeviceDay(
  actionDay: string,
  time: string | null,
  actionZone: string,
  deviceZone: string,
  clock: Pick<TimezonePort, "fromLocal" | "formatLocal">,
): string {
  if (time === null) return actionDay;
  const local = clock.fromLocal(actionDay, time, actionZone);
  if (!local.ok) return actionDay;
  return clock.formatLocal(local.iso, deviceZone, "date");
}
