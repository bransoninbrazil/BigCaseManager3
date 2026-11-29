// a-004 visibleRange：周日为第一列；月视图只排到含月末的那一周，不要多余空周。真值已用日历推过。
import { describe, expect, it } from "vitest";
import { visibleRange } from "./contract";

describe("a-004 visibleRange 周日第一列", () => {
  it("2026-01 月：2025-12-28 至 2026-01-31，5 周，35 天", () => {
    const r = visibleRange("month", "2026-01");
    expect(r).toEqual({
      start: "2025-12-28", end: "2026-01-31",
      days: r.days, weekCount: 5, weekStart: 7,
    });
    expect(r.days).toHaveLength(35);
    expect(r.days[0]).toBe("2025-12-28");
    expect(r.days[34]).toBe("2026-01-31");
  });
  it("2026-01-15 锚点与 2026-01 同月", () => {
    expect(visibleRange("month", "2026-01-15")).toMatchObject({ start: "2025-12-28", end: "2026-01-31", weekCount: 5 });
  });
  it("2026-02 恰好四周（2/1 周日、2/28 周六），不要补第 5 行空周", () => {
    const r = visibleRange("month", "2026-02");
    expect(r.start).toBe("2026-02-01");
    expect(r.end).toBe("2026-02-28");
    expect(r.weekCount).toBe(4);
    expect(r.days).toHaveLength(28);
  });
  it("2026-05 跨 6 周：2026-04-26 至 2026-06-06", () => {
    const r = visibleRange("month", "2026-05");
    expect(r.start).toBe("2026-04-26");
    expect(r.end).toBe("2026-06-06");
    expect(r.weekCount).toBe(6);
    expect(r.days).toHaveLength(42);
  });
  it("周视图：2026-01-05（周一）所在周是 01-04 周日 至 01-10 周六", () => {
    const r = visibleRange("week", "2026-01-05");
    expect(r).toMatchObject({ start: "2026-01-04", end: "2026-01-10", weekCount: 1, weekStart: 7 });
    expect(r.days).toEqual(["2026-01-04", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10"]);
    expect(visibleRange("week", "2026-01-04").start).toBe("2026-01-04");
    expect(visibleRange("week", "2026-01-10").end).toBe("2026-01-10");
  });
});
