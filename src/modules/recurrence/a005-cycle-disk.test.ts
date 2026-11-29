// a-005 磁盘 cycle 与 5.0.4 互认；不用真名。
import { describe, expect, it } from "vitest";
import { fromDiskCycle, kindForCycle, nextDay, occurrenceDays, ruleFromLegacyKind, ruleText, textForAct, toDiskCycle } from "./contract";

describe("a-005 cycle 磁盘往返与旧 kind", () => {
  it("周日写成 every + weekly_6，读回 weekly ISO 7", () => {
    const rule = { kind: "weekly" as const, weekdays: [7] };
    const disk = toDiskCycle(rule);
    expect(disk).toEqual({ kind: "every", every: 1, unit: "week", weekdays: [7] });
    expect(kindForCycle(rule)).toBe("weekly_6");
    expect(fromDiskCycle(disk)).toEqual(rule);
  });
  it("每月第 N 个工作日、每月最后一天、仅一次不写内存键", () => {
    expect(toDiskCycle({ kind: "nthWorkday", n: 5 })).toEqual({ kind: "monthNthWorkday", n: 5 });
    expect(kindForCycle({ kind: "nthWorkday", n: 5 })).toBe("monthly_workday_5");
    expect(fromDiskCycle({ kind: "monthNthWorkday", n: 5 })).toEqual({ kind: "nthWorkday", n: 5 });
    expect(toDiskCycle({ kind: "lastDayOfMonth" })).toEqual({ kind: "monthLastDay" });
    expect(kindForCycle({ kind: "lastDayOfMonth" })).toBe("monthly_last_day");
    expect(toDiskCycle({ kind: "once" })).toEqual({ kind: "once" });
    expect(kindForCycle({ kind: "once" })).toBe("once");
    expect(fromDiskCycle({ kind: "once" })).toEqual({ kind: "once" });
  });
  it("旧 kind：weekly_2nd_workday→每周二；monthly_last_day、repeat_day_3、once", () => {
    expect(ruleFromLegacyKind("weekly_2nd_workday")).toEqual({ kind: "weekly", weekdays: [2] });
    expect(ruleFromLegacyKind("monthly_last_day")).toEqual({ kind: "lastDayOfMonth" });
    expect(ruleFromLegacyKind("monthly_workday_5")).toEqual({ kind: "nthWorkday", n: 5 });
    expect(ruleFromLegacyKind("repeat_day_3")).toEqual({ kind: "every", n: 3, unit: "day" });
    expect(ruleFromLegacyKind("once")).toEqual({ kind: "once" });
    expect(ruleFromLegacyKind("workdays")).toEqual({ kind: "weekdays" });
  });
  it("textForAct 按 5.0.4 拼接", () => {
    expect(textForAct({ kind: "weekdays" }, "18:00", "提示填表人填日报", "2026-01-01")).toBe("工作日 18:00：提示填表人填日报");
    expect(textForAct({ kind: "once" }, null, "只做一次", "2026-01-08")).toBe("不重复：只做一次");
  });
});

describe("a-005 once 发生日（已在 occurrence 落地）", () => {
  it("只在开始日发生；开始日之前没有下次", () => {
    expect(occurrenceDays({ kind: "once" }, "2026-01-08", "UTC", "2026-01-01", "2026-01-31")).toEqual(["2026-01-08"]);
    expect(nextDay({ kind: "once" }, "2026-01-08", "UTC", "2026-01-08")).toBe("2026-01-08");
    expect(nextDay({ kind: "once" }, "2026-01-08", "UTC", "2026-01-09")).toBe(null);
    expect(ruleText({ kind: "once" })).toBe("不重复");
  });
});
