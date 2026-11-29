import type { CycleRule } from "../contract";

const WEEKDAY = ["", "一", "二", "三", "四", "五", "六", "日"] as const;
const UNIT_LABEL: Record<"day" | "week" | "month" | "year", string> = {
  day: "天", week: "周", month: "个月", year: "年",
};

function dayOf(startDay: string | undefined): { m: number; d: number } | null {
  if (startDay === undefined || startDay.length < 10) return null;
  const m = Number(startDay.slice(5, 7));
  const d = Number(startDay.slice(8, 10));
  if (!Number.isFinite(m) || !Number.isFinite(d) || m < 1 || d < 1) return null;
  return { m, d };
}

function weekdayNames(days: readonly number[]): string {
  const names: string[] = [];
  for (const w of days) {
    if (w >= 1 && w <= 7) names.push(WEEKDAY[w] as string);
  }
  return names.join("、");
}

/** 周期规则中文。日历悬停卡、当天列表与 0.0.5 例行页共用。文案沿用 5.0.4 cycleText330。 */
export function ruleText(rule: CycleRule, startDay?: string): string {
  switch (rule.kind) {
    case "daily":
      return "每天";
    case "weekdays":
      return "工作日";
    case "weekly": {
      const names = weekdayNames(rule.weekdays);
      return names === "" ? "每周" : `每周${names}`;
    }
    case "every": {
      if (rule.n === 1 && rule.unit === "day") return "每天";
      if (rule.n === 1 && rule.unit === "week") return "每周";
      if (rule.n === 1 && rule.unit === "month") {
        const md = dayOf(startDay);
        return md === null ? "每月" : `每月 ${md.d} 日`;
      }
      if (rule.n === 1 && rule.unit === "year") {
        const md = dayOf(startDay);
        return md === null ? "每年" : `每年 ${md.m} 月 ${md.d} 日`;
      }
      return `每 ${rule.n} ${UNIT_LABEL[rule.unit]}`;
    }
    case "nthWorkday":
      return `每月第 ${rule.n} 个工作日`;
    case "lastDayOfMonth":
      return "每月最后一天";
    case "nthWeekday": {
      const name = rule.weekday >= 1 && rule.weekday <= 7 ? (WEEKDAY[rule.weekday] as string) : "";
      return `每月第 ${rule.n} 个周${name}`;
    }
    case "once":
      return "不重复";
  }
}
