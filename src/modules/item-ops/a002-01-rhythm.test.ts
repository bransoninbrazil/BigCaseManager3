// a-002-01 nextDueByRhythm（纯函数）：按 PRD 3.2「环节」+ data-api-002 §1.3。fromDay = 完成日（+08:00）。
import { describe, expect, it } from "vitest";
import { nextDueByRhythm } from "./contract";

const d = (rhythm: string | null, from = "2026-01-05", prev: string | null = null) => nextDueByRhythm(rhythm, from, prev);
const day = (due: string) => ({ kind: "date", due });

describe("a-002-01 nextDueByRhythm", () => {
  it.each([
    ["每天", "2026-01-06"], ["每日", "2026-01-06"],
    ["每周", "2026-01-12"], ["每星期", "2026-01-12"],
    ["每两周", "2026-01-19"], ["双周", "2026-01-19"],
    ["每月", "2026-02-05"], ["每季度", "2026-04-05"], ["每年", "2027-01-05"],
    ["每3天", "2026-01-08"], ["每三天", "2026-01-08"], ["每2周", "2026-01-19"], ["每2月", "2026-03-05"], ["2天", "2026-01-07"],
    ["每周二", "2026-01-06"], ["每周一", "2026-01-12"], ["每周日", "2026-01-11"],
  ])("「%s」从 2026-01-05（周一）→ %s", (rhythm, due) => {
    expect(d(rhythm)).toEqual(day(due));
  });
  it("每月从 1 月 31 日 → 2 月 28 日（月末截断）", () => {
    expect(d("每月", "2026-01-31")).toEqual(day("2026-02-28"));
  });
  it("工作日：周五 → 下周一；周一 → 周二", () => {
    expect(d("工作日", "2026-01-09")).toEqual(day("2026-01-12"));
    expect(d("工作日", "2026-01-05")).toEqual(day("2026-01-06"));
  });
  it("「完成」/空/null/前后空白 → end", () => {
    for (const r of ["完成", " 完成 ", "", null]) expect(d(r)).toEqual({ kind: "end" });
  });
  it("认不出 → unknown，不猜", () => {
    expect(d("看情况")).toEqual({ kind: "unknown" });
    expect(d("每周一三五")).toEqual({ kind: "unknown" });
  });
  it("上一环节 due 带时刻 → 新 due 保留同一时刻（+08:00 原样）", () => {
    expect(d("每天", "2026-01-05", "2026-01-06T07:30:00.000+08:00")).toEqual(day("2026-01-06T07:30:00.000+08:00"));
  });
  it("上一环节 due 只有日期 → 新 due 只日期", () => {
    expect(d("每天", "2026-01-05", "2026-01-04")).toEqual(day("2026-01-06"));
  });
});
