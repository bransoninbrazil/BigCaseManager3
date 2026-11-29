/** a-002-01：按跟进节奏推下一环节日期（纯字符串/UTC 日期算术，不用 Intl）。 */
import type { RhythmNext } from "../contract";

const DAY_MS = 86400000;
const WEEKDAY: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
const CN_NUM: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function parseNum(text: string): number | null {
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    return n > 0 ? n : null;
  }
  const n = CN_NUM[text];
  return n === undefined ? null : n;
}

function dayMs(day: string): number {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  return Date.UTC(y, m - 1, d);
}

function fmt(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  const pad = (v: number): string => (v < 10 ? "0" + String(v) : String(v));
  return String(y) + "-" + pad(m) + "-" + pad(d);
}

function addDays(day: string, n: number): string {
  return fmt(dayMs(day) + n * DAY_MS);
}

function addMonths(day: string, n: number): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = d > last ? last : d;
  return fmt(Date.UTC(ny, nm, nd));
}

function addYears(day: string, n: number): string {
  return addMonths(day, n * 12);
}

function nextWeekday(day: string, target: number): string {
  const cur = new Date(dayMs(day)).getUTCDay();
  let delta = (target - cur + 7) % 7;
  if (delta === 0) delta = 7;
  return addDays(day, delta);
}

function nextWorkday(day: string): string {
  let next = addDays(day, 1);
  for (;;) {
    const wd = new Date(dayMs(next)).getUTCDay();
    if (wd !== 0 && wd !== 6) return next;
    next = addDays(next, 1);
  }
}

function computeDay(rhythm: string, fromDay: string): string | null {
  if (rhythm === "每天" || rhythm === "每日") return addDays(fromDay, 1);
  if (rhythm === "工作日") return nextWorkday(fromDay);
  if (rhythm === "每周" || rhythm === "每星期") return addDays(fromDay, 7);
  if (rhythm === "每两周" || rhythm === "双周") return addDays(fromDay, 14);
  if (rhythm === "每月") return addMonths(fromDay, 1);
  if (rhythm === "每季度") return addMonths(fromDay, 3);
  if (rhythm === "每年") return addYears(fromDay, 1);

  const weekly = /^每(?:周|星期)([一二三四五六日天])$/.exec(rhythm);
  if (weekly) {
    const wd = WEEKDAY[weekly[1] as string];
    return wd === undefined ? null : nextWeekday(fromDay, wd);
  }

  const every = /^每([0-9一二三四五六七八九十]+)(天|周|月|年)$/.exec(rhythm);
  if (every) {
    const n = parseNum(every[1] as string);
    if (n === null) return null;
    const unit = every[2];
    if (unit === "天") return addDays(fromDay, n);
    if (unit === "周") return addDays(fromDay, n * 7);
    if (unit === "月") return addMonths(fromDay, n);
    return addYears(fromDay, n);
  }

  const bare = /^([0-9一二三四五六七八九十]+)(天|周|月)$/.exec(rhythm);
  if (bare) {
    const n = parseNum(bare[1] as string);
    if (n === null) return null;
    const unit = bare[2];
    if (unit === "天") return addDays(fromDay, n);
    if (unit === "周") return addDays(fromDay, n * 7);
    return addMonths(fromDay, n);
  }

  return null;
}

export function nextDueByRhythm(rhythm: string | null, fromDay: string, prevDue: string | null): RhythmNext {
  const text = rhythm === null ? "" : rhythm.trim();
  if (text === "" || text === "完成") return { kind: "end" };
  const day = computeDay(text, fromDay);
  if (day === null) return { kind: "unknown" };
  const suffix = prevDue !== null && prevDue.length > 10 ? prevDue.slice(10) : "";
  return { kind: "date", due: day + suffix };
}
