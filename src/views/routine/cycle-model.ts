import type { RoutineCycle, ZonePref } from "./routine-port";

export type CycleUnit = "day" | "week" | "month" | "year";
export type CyclePreset =
  | "daily"
  | "weekdays"
  | "sunday"
  | "month1"
  | "nthWorkday"
  | "lastDay"
  | "every"
  | "once";

export interface CycleDraft {
  preset: CyclePreset;
  n: number;
  unit: CycleUnit;
  weekdays: readonly number[];
}

export const CYCLE_PRESETS: readonly { id: CyclePreset; label: string }[] = [
  { id: "daily", label: "每天" },
  { id: "weekdays", label: "工作日" },
  { id: "sunday", label: "每周日" },
  { id: "month1", label: "每月 1 日" },
  { id: "nthWorkday", label: "每月第 N 个工作日" },
  { id: "lastDay", label: "每月最后一天" },
  { id: "every", label: "自定义间隔" },
  { id: "once", label: "仅一次" },
];

export const UNIT_LABEL: Readonly<Record<CycleUnit, string>> = {
  day: "天",
  week: "周",
  month: "月",
  year: "年",
};

export const WEEKDAY_LABEL: readonly string[] = ["一", "二", "三", "四", "五", "六", "日"];

export const ZONE_PREFS: readonly ZonePref[] = ["巴西", "墨西哥", "中国", "越南", "跟随系统"];

export const DEFAULT_ZONE_PREF: ZonePref = "巴西";

export const DEFAULT_DRAFT: CycleDraft = {
  preset: "daily",
  n: 1,
  unit: "day",
  weekdays: [],
};

function sortedUniqueWeekdays(days: readonly number[]): number[] {
  const seen = new Set<number>();
  for (const d of days) {
    seen.add(d);
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function draftFromRule(rule: RoutineCycle): CycleDraft {
  switch (rule.kind) {
    case "daily":
      return { ...DEFAULT_DRAFT, preset: "daily" };
    case "weekdays":
      return { ...DEFAULT_DRAFT, preset: "weekdays" };
    case "once":
      return { ...DEFAULT_DRAFT, preset: "once" };
    case "lastDayOfMonth":
      return { ...DEFAULT_DRAFT, preset: "lastDay" };
    case "weekly": {
      const days = sortedUniqueWeekdays(rule.weekdays);
      if (days.length === 1 && days[0] === 7) {
        return { ...DEFAULT_DRAFT, preset: "sunday" };
      }
      return { ...DEFAULT_DRAFT, preset: "every", n: 1, unit: "week", weekdays: days };
    }
    case "every": {
      if (rule.n === 1 && rule.unit === "month") {
        return { ...DEFAULT_DRAFT, preset: "month1" };
      }
      return { ...DEFAULT_DRAFT, preset: "every", n: rule.n, unit: rule.unit };
    }
    case "nthWorkday":
      return { ...DEFAULT_DRAFT, preset: "nthWorkday", n: rule.n };
    case "nthWeekday":
      return {
        ...DEFAULT_DRAFT,
        preset: "every",
        n: 1,
        unit: "week",
        weekdays: [rule.weekday],
      };
  }
}

export function ruleFromDraft(d: CycleDraft): RoutineCycle {
  switch (d.preset) {
    case "daily":
      return { kind: "daily" };
    case "weekdays":
      return { kind: "weekdays" };
    case "sunday":
      return { kind: "weekly", weekdays: [7] };
    case "month1":
      return { kind: "every", n: 1, unit: "month" };
    case "nthWorkday":
      return { kind: "nthWorkday", n: d.n };
    case "lastDay":
      return { kind: "lastDayOfMonth" };
    case "once":
      return { kind: "once" };
    case "every": {
      if (d.unit === "week" && d.n === 1 && d.weekdays.length > 0) {
        return { kind: "weekly", weekdays: sortedUniqueWeekdays(d.weekdays) };
      }
      return { kind: "every", n: d.n, unit: d.unit };
    }
  }
}

export function validateCycle(d: CycleDraft): string | null {
  if (d.preset === "every") {
    if (!Number.isInteger(d.n)) {
      return "间隔须为 1–999 的整数";
    }
    if (d.n < 1 || d.n > 999) {
      return "间隔须为 1–999 的整数";
    }
    if (d.unit === "week" && d.weekdays.length > 0 && d.n !== 1) {
      return "多选星期只支持每 1 周";
    }
    return null;
  }
  if (d.preset === "nthWorkday") {
    if (!Number.isInteger(d.n)) {
      return "第 N 个工作日须为 1–23";
    }
    if (d.n < 1 || d.n > 23) {
      return "第 N 个工作日须为 1–23";
    }
    return null;
  }
  return null;
}

function unitWord(unit: CycleUnit): string {
  switch (unit) {
    case "day":
      return "天";
    case "week":
      return "周";
    case "month":
      return "月";
    case "year":
      return "年";
  }
}

export function cycleLabel(rule: RoutineCycle): string {
  switch (rule.kind) {
    case "daily":
      return "每天";
    case "weekdays":
      return "工作日";
    case "weekly": {
      const days = sortedUniqueWeekdays(rule.weekdays);
      const names = days.map((d) => WEEKDAY_LABEL[d - 1] ?? "").join("、");
      return "每周" + names;
    }
    case "every": {
      if (rule.n === 1) {
        return "每" + unitWord(rule.unit);
      }
      return "每 " + String(rule.n) + " " + unitWord(rule.unit);
    }
    case "nthWorkday":
      return "每月第 " + String(rule.n) + " 个工作日";
    case "lastDayOfMonth":
      return "每月最后一天";
    case "nthWeekday": {
      const name = WEEKDAY_LABEL[rule.weekday - 1] ?? "";
      return "每月第 " + String(rule.n) + " 个周" + name;
    }
    case "once":
      return "仅一次";
  }
}

export function snapStartDay(d: CycleDraft, startDay: string): string {
  if (d.preset !== "month1") {
    return startDay;
  }
  const parts = startDay.split("-");
  if (parts.length !== 3) {
    return startDay;
  }
  const yearStr = parts[0] ?? "";
  const monthStr = parts[1] ?? "";
  const dayStr = parts[2] ?? "";
  if (dayStr === "01") {
    return startDay;
  }
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    return startDay;
  }
  let nextYear = year;
  let nextMonth = month + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear = year + 1;
  }
  const y = String(nextYear).padStart(4, "0");
  const m = String(nextMonth).padStart(2, "0");
  return y + "-" + m + "-01";
}

export function zoneOfPref(p: ZonePref): string | null {
  switch (p) {
    case "巴西":
      return "America/Sao_Paulo";
    case "墨西哥":
      return "America/Mexico_City";
    case "中国":
      return "Asia/Shanghai";
    case "越南":
      return "Asia/Ho_Chi_Minh";
    case "跟随系统":
      return null;
  }
}

export function prefOfZone(tz: string | null): ZonePref {
  switch (tz) {
    case "America/Sao_Paulo":
      return "巴西";
    case "America/Mexico_City":
      return "墨西哥";
    case "Asia/Shanghai":
      return "中国";
    case "Asia/Ho_Chi_Minh":
      return "越南";
    default:
      return "跟随系统";
  }
}
