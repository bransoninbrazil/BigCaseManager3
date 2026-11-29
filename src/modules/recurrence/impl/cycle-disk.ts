import type { CycleRule, CycleUnit, DiskCycle } from "../contract";
import { ruleText } from "./rule-text";

const WORKDAYS: readonly number[] = [1, 2, 3, 4, 5];

function isWorkdays(weekdays: readonly number[]): boolean {
  if (weekdays.length !== WORKDAYS.length) return false;
  const sorted = [...weekdays].sort((a, b) => a - b);
  return sorted.every((d, i) => d === WORKDAYS[i]);
}

/** 把内存 CycleRule 写成 5.0.4 磁盘 cycle。 */
export function toDiskCycle(rule: CycleRule): Exclude<DiskCycle, { kind: "legacy" }> {
  switch (rule.kind) {
    case "daily":
      return { kind: "every", every: 1, unit: "day" };
    case "weekdays":
      return { kind: "every", every: 1, unit: "week", weekdays: WORKDAYS };
    case "weekly":
      return { kind: "every", every: 1, unit: "week", weekdays: rule.weekdays };
    case "every":
      return { kind: "every", every: rule.n, unit: rule.unit };
    case "nthWorkday":
      return { kind: "monthNthWorkday", n: rule.n };
    case "lastDayOfMonth":
      return { kind: "monthLastDay" };
    case "nthWeekday":
      return { kind: "every", every: 1, unit: "month", weekdays: [rule.weekday] };
    case "once":
      return { kind: "once" };
  }
}

/** 磁盘 cycle → 内存 CycleRule；legacy 能识别则展开，不能则 null。 */
export function fromDiskCycle(cycle: DiskCycle): CycleRule | null {
  switch (cycle.kind) {
    case "every": {
      if (cycle.unit === "day" && cycle.every === 1) return { kind: "daily" };
      if (cycle.unit === "week" && cycle.every === 1) {
        const weekdays = cycle.weekdays ?? [];
        if (isWorkdays(weekdays)) return { kind: "weekdays" };
        if (weekdays.length > 0) return { kind: "weekly", weekdays };
      }
      return { kind: "every", n: cycle.every, unit: cycle.unit };
    }
    case "monthNthWorkday":
      return { kind: "nthWorkday", n: cycle.n };
    case "monthLastDay":
      return { kind: "lastDayOfMonth" };
    case "once":
      return { kind: "once" };
    case "legacy":
      return fromLegacyText(cycle.text);
  }
}

function fromLegacyText(text: string): CycleRule | null {
  const nth = /每月第\s*(\d+)\s*个工作日/.exec(text);
  if (nth) return { kind: "nthWorkday", n: Number(nth[1]) };
  if (/每月最后一天|月末/.test(text)) return { kind: "lastDayOfMonth" };
  return null;
}

/** 5.0.4 磁盘 kind 字符串。 */
export function kindForCycle(rule: CycleRule): string {
  switch (rule.kind) {
    case "daily":
      return "daily";
    case "weekdays":
      return "workdays";
    case "weekly": {
      if (rule.weekdays.length === 1) {
        const iso = rule.weekdays[0];
        if (iso === undefined) return "repeat_week_1";
        return `weekly_${iso - 1}`;
      }
      return "repeat_week_1";
    }
    case "every":
      return `repeat_${rule.unit}_${rule.n}`;
    case "nthWorkday":
      return `monthly_workday_${rule.n}`;
    case "lastDayOfMonth":
      return "monthly_last_day";
    case "nthWeekday":
      return `repeat_month_1`;
    case "once":
      return "once";
  }
}

/** 5.0.4 text = 规则文案 + 可选时刻 + 动作内容。 */
export function textForAct(rule: CycleRule, time: string | null, action: string, startDay: string): string {
  const base = ruleText(rule, startDay);
  if (time) return `${base} ${time}：${action}`;
  return `${base}：${action}`;
}

/** 旧 kind 兜底（含 weekly_2nd_workday、monthly_*、repeat_*、once）。 */
export function ruleFromLegacyKind(kind: string): CycleRule | null {
  if (kind === "daily") return { kind: "daily" };
  if (kind === "workdays") return { kind: "weekdays" };
  if (kind === "once") return { kind: "once" };
  if (kind === "monthly_last_day") return { kind: "lastDayOfMonth" };
  if (kind === "weekly_2nd_workday") return { kind: "weekly", weekdays: [2] };

  const weekly = /^weekly_([0-6])$/.exec(kind);
  if (weekly) return { kind: "weekly", weekdays: [Number(weekly[1]) + 1] };

  const monthly = /^monthly_workday_(\d+)$/.exec(kind);
  if (monthly) return { kind: "nthWorkday", n: Number(monthly[1]) };

  const repeat = /^repeat_(day|week|month|year)_(\d+)$/.exec(kind);
  if (repeat) {
    const unit = repeat[1] as CycleUnit;
    const n = Number(repeat[2]);
    if (unit === "day" && n === 1) return { kind: "daily" };
    return { kind: "every", n, unit };
  }

  return null;
}
