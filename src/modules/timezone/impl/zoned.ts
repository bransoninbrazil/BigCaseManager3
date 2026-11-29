/** 摘自 /workspace/dev-modules/timezone/src/time.ts，仅保留本任务需要的函数。 */
import { STORAGE_OFFSET, STORAGE_TIME_ZONE } from "../constants";

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

function readPart(parts: Intl.DateTimeFormatPart[], type: string): number {
  const found = parts.find((p) => p.type === type);
  if (!found) throw new Error(`missing_part: ${type}`);
  const value = Number(found.value);
  if (!Number.isFinite(value)) throw new Error(`bad_part: ${type}`);
  return value;
}

/** 取某瞬间在指定时区的墙钟分量。 */
export function partsIn(at: Date, tz: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = fmt.formatToParts(at);
  const hour = readPart(parts, "hour") % 24;
  return {
    year: readPart(parts, "year"),
    month: readPart(parts, "month"),
    day: readPart(parts, "day"),
    hour,
    minute: readPart(parts, "minute"),
    second: readPart(parts, "second"),
  };
}

/** 上海墙钟 ISO，带毫秒与存储偏移。 */
export function storageIsoOf(at: Date): string {
  const p = partsIn(at, STORAGE_TIME_ZONE);
  const ms = at.getMilliseconds();
  return (
    `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}` +
    `T${pad(p.hour, 2)}:${pad(p.minute, 2)}:${pad(p.second, 2)}.${pad(ms, 3)}${STORAGE_OFFSET}`
  );
}

/** 上海日期 YYYY-MM-DD。 */
export function storageDayOf(at: Date): string {
  const p = partsIn(at, STORAGE_TIME_ZONE);
  return `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`;
}

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** 把某时区的墙钟时间转成瞬间；不存在/有歧义返回 null。 */
export function zonedDateTimeToIso(date: string, time: string, tz: string): string | null {
  const dateParts = date.split("-").map(Number);
  const timeParts = time.split(":").map(Number);
  const y = dateParts[0];
  const mo = dateParts[1];
  const d = dateParts[2];
  const h = timeParts[0];
  const mi = timeParts[1];
  if (y === undefined || mo === undefined || d === undefined) return null;
  if (h === undefined || mi === undefined) return null;
  if (![y, mo, d, h, mi].every((n) => Number.isFinite(n))) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi, 0, 0);
  const offsets = new Set<number>();
  for (const probe of [guess - 86400000, guess, guess + 86400000]) {
    const p = partsIn(new Date(probe), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    offsets.add(asUtc - probe);
  }
  const matches: number[] = [];
  for (const off of offsets) {
    const candidate = guess - off;
    const p = partsIn(new Date(candidate), tz);
    if (
      p.year === y &&
      p.month === mo &&
      p.day === d &&
      p.hour === h &&
      p.minute === mi &&
      p.second === 0
    ) {
      matches.push(candidate);
    }
  }
  if (matches.length !== 1) return null;
  const instant = matches[0];
  if (instant === undefined) return null;
  return storageIsoOf(new Date(instant));
}

/** 按格式输出某时区的墙钟字符串。 */
export function formatIn(iso: string, tz: string, format: "date" | "time" | "datetime"): string {
  const at = new Date(iso);
  const p = partsIn(at, tz);
  const dateStr = `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`;
  const timeStr = `${pad(p.hour, 2)}:${pad(p.minute, 2)}`;
  if (format === "date") return dateStr;
  if (format === "time") return timeStr;
  return `${dateStr} ${timeStr}`;
}

export { isValidTimeZone };
