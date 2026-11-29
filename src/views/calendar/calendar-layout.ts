import type { Options } from "../../modules/store/contract";
import type { TimezonePort } from "../../modules/timezone/contract";
import { BOTTOM_TITLE } from "../today/today-layout";
import type { CalendarEntryVM, CalendarFixedVM, CalendarWho } from "./calendar-port";

export const UPPER_TITLE = "未完事项·临时追加";
export const NOT_READY_TEXT = "日历数据接口尚未接入（等数据层 0.0.4）";
export const NOT_TODAY_TITLE = "只能打卡今天";
export const CAL_WHO_ITEMS: readonly { value: CalendarWho; label: string }[] = [
  { value: "mine", label: "我的" },
  { value: "others", label: "其他人的" },
  { value: "all", label: "全部" },
];

/** 格内顺序：未完成在前、已完成在后，各自保持原顺序；month 模式再按 `${source}:${recordId}` 去重（保留排序后第一条；同名不同条全部保留），week 不去重。 */
export function cellEntries(
  entries: readonly CalendarEntryVM[],
  mode: "month" | "week",
): CalendarEntryVM[] {
  const sorted = [
    ...entries.filter((e) => !e.done),
    ...entries.filter((e) => e.done),
  ];
  if (mode === "week") {
    return sorted;
  }
  const seen = new Set<string>();
  const out: CalendarEntryVM[] = [];
  for (const e of sorted) {
    const id = `${e.source}:${e.recordId}`;
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push(e);
  }
  return out;
}

/** 下区收起时标题里的「下一个 HH:mm」：fixed 里 time 非 null 的；after 非 null 时只取 time >= after（字符串比较）；取最小，没有返回 null。 */
export function nextFixedTime(
  fixed: readonly CalendarFixedVM[],
  after: string | null,
): string | null {
  let min: string | null = null;
  for (const f of fixed) {
    const t = f.time;
    if (t === null) {
      continue;
    }
    if (after !== null && t < after) {
      continue;
    }
    if (min === null || t < min) {
      min = t;
    }
  }
  return min;
}

/** collapsed 且 next 非 null → `${BOTTOM_TITLE} · 下一个 ${next}`；否则 BOTTOM_TITLE。 */
export function bottomTitle(collapsed: boolean, next: string | null): string {
  if (collapsed && next !== null) {
    return `${BOTTOM_TITLE} · 下一个 ${next}`;
  }
  return BOTTOM_TITLE;
}

/** 图例：primaries 依次 { label: p, colorKey: options.primaryColors[p] ?? "" }；priorityColorKey 非空时末尾再加 { label: "重点", colorKey: priorityColorKey }。 */
export function legendOf(options: Options): { label: string; colorKey: string }[] {
  const out: { label: string; colorKey: string }[] = options.primaries.map((p) => ({
    label: p,
    colorKey: options.primaryColors[p] ?? "",
  }));
  if (options.priorityColorKey !== "") {
    out.push({ label: "重点", colorKey: options.priorityColorKey });
  }
  return out;
}

/** 拖到 day 后的新 due：due 为 null 或不含 "T" → { ok: true, due: day }；否则 time = clock.formatLocal(due, tz, "time")，r = clock.fromLocal(day, time, tz)，r.ok → { ok: true, due: r.iso }，否则 { ok: false }。tz 用 clock.deviceTimeZone()。 */
export function movedDue(
  due: string | null,
  day: string,
  clock: TimezonePort,
): { ok: true; due: string } | { ok: false } {
  if (due === null || !due.includes("T")) {
    return { ok: true, due: day };
  }
  const tz = clock.deviceTimeZone();
  const time = clock.formatLocal(due, tz, "time");
  const r = clock.fromLocal(day, time, tz);
  if (r.ok) {
    return { ok: true, due: r.iso };
  }
  return { ok: false };
}
