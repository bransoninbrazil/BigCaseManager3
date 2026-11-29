import { describe, expect, it } from "vitest";
import { ruleText } from "./contract";

describe("ruleText 周期中文", () => {
  it("每天、工作日、每周某几天", () => {
    expect(ruleText({ kind: "daily" })).toBe("每天");
    expect(ruleText({ kind: "weekdays" })).toBe("工作日");
    expect(ruleText({ kind: "weekly", weekdays: [7] })).toBe("每周日");
    expect(ruleText({ kind: "weekly", weekdays: [1, 3] })).toBe("每周一、三");
  });
  it("每 N 与按月/年、第 N 个工作日、最后一天、第 N 个星期几", () => {
    expect(ruleText({ kind: "every", n: 2, unit: "day" })).toBe("每 2 天");
    expect(ruleText({ kind: "every", n: 1, unit: "month" }, "2026-01-15")).toBe("每月 15 日");
    expect(ruleText({ kind: "every", n: 1, unit: "year" }, "2026-03-08")).toBe("每年 3 月 8 日");
    expect(ruleText({ kind: "nthWorkday", n: 5 })).toBe("每月第 5 个工作日");
    expect(ruleText({ kind: "lastDayOfMonth" })).toBe("每月最后一天");
    expect(ruleText({ kind: "nthWeekday", n: 2, weekday: 2 })).toBe("每月第 2 个周二");
    expect(ruleText({ kind: "once" })).toBe("不重复");
  });
});
