// a-005 parseRoutine 补新周期种类与旧 kind 兜底；不能识别的 legacy 跳过动作、整组仍成功。
import { describe, expect, it } from "vitest";
import { parseRoutine } from "./contract";

const group = (acts: unknown[]) => parseRoutine({
  record_id: "recR9", 事项: "月结清单", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  负责人: [], 协助人: [], 状态: [], 例行规则: acts,
});

describe("a-005 parseRoutine 新周期与旧 kind", () => {
  it("读 monthNthWorkday / monthLastDay / once / system 时区", () => {
    const r = group([
      { v: 330, id: "recR9#0", kind: "monthly_workday_5", cycle: { kind: "monthNthWorkday", n: 5 }, time: "09:00", start: "2026-01-01", action: "对账", owners: ["负责人甲"], helpers: [], tz: "Asia/Shanghai" },
      { v: 330, id: "recR9#1", kind: "monthly_last_day", cycle: { kind: "monthLastDay" }, time: null, start: "2026-01-01", action: "归档", owners: [], helpers: [], tz: "system" },
      { v: 330, id: "recR9#2", kind: "once", cycle: { kind: "once" }, time: "10:00", start: "2026-02-01", action: "只做一次", owners: ["负责人乙"], helpers: [], tz: "America/Sao_Paulo" },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.acts.map((a) => a.rule)).toEqual([
      { kind: "nthWorkday", n: 5 },
      { kind: "lastDayOfMonth" },
      { kind: "once" },
    ]);
    expect(r.value.acts[1]?.tz).toBe("system");
  });
  it("没有 cycle 的旧 kind 也能展开；weekly_2nd_workday 当每周二；认不出的 legacy 跳过但整组成功", () => {
    const r = group([
      { id: "recR9#0", kind: "workdays", text: "工作日 18:00：填日报", time: "18:00", start: "2026-01-01", action: "填日报", owners: ["负责人甲"], helpers: [] },
      { id: "recR9#1", kind: "weekly_2nd_workday", time: "09:00", start: "2026-01-01", action: "评价", owners: [], helpers: [] },
      { v: 330, id: "recR9#2", kind: "legacy", cycle: { kind: "legacy", text: "无法识别的旧规则xyz" }, time: null, start: "2026-01-01", action: "旧", owners: [], helpers: [] },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.acts.map((a) => a.id)).toEqual(["recR9#0", "recR9#1"]);
    expect(r.value.acts[0]?.rule).toEqual({ kind: "weekdays" });
    expect(r.value.acts[1]?.rule).toEqual({ kind: "weekly", weekdays: [2] });
  });
});
