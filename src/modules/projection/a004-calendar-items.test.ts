// a-004 query {view:"calendar"} 格子事项：设备日归格、无 due 不进、机器人隐藏、已完成留在格内最后、月视图按标题去重。夹具真值已按圣保罗日算过。
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const spec = (o: Partial<CalendarSpec> = {}): CalendarSpec =>
  ({ view: "calendar", who: "all", mode: "month", anchor: "2026-01", ...o });
const cal = (patch?: (f: Record<string, string>) => void, o?: Partial<CalendarSpec>) =>
  query(projSnap(patch), spec(o)) as CalendarResult;
const idsOn = (r: CalendarResult, day: string) =>
  r.cells.find((c) => c.day === day)?.items.map((x) => x.recordId) ?? [];

describe("a-004 calendar 格子事项", () => {
  it("view 是 calendar，today 是设备日 2026-01-05；1 月 5 周周日开头", () => {
    const r = cal();
    expect(r.view).toBe("calendar");
    expect(r.today).toBe("2026-01-05");
    expect(r.range).toMatchObject({ start: "2025-12-28", end: "2026-01-31", weekCount: 5, weekStart: 7 });
    expect(r.cells).toHaveLength(35);
    expect(r.cells[0]?.day).toBe("2025-12-28");
    expect(r.cells[0]?.inMonth).toBe(false);
    expect(r.cells.find((c) => c.day === "2026-01-01")?.inMonth).toBe(true);
  });
  it("分格（圣保罗）：I2 在 01-03，I1/I3 在 01-05，I4 在 01-06；I8 机器人不出现；无 due 的 I9/I11/I12 和取消 I6、归档 I7 不进", () => {
    const r = cal();
    expect(idsOn(r, "2026-01-03")).toEqual(["recI2"]);
    expect([...idsOn(r, "2026-01-05")].sort()).toEqual(["recI1", "recI3"]);
    expect(idsOn(r, "2026-01-06")).toEqual(["recI4"]);
    const all = r.cells.flatMap((c) => c.items.map((x) => x.recordId));
    expect(all).not.toContain("recI8");
    expect(all).not.toContain("recI9");
    expect(all).not.toContain("recI11");
    expect(all).not.toContain("recI12");
    expect(all).not.toContain("recI6");
    expect(all).not.toContain("recI7");
    expect(all).not.toContain("recI5"); // 已完成但无 due，不进格子
    expect(r.counts.visible).toBe(all.length);
  });
  it("标题不带编号", () => {
    const r = cal();
    for (const cell of r.cells) {
      for (const row of cell.items) {
        expect(row.title).not.toMatch(/\[U-/);
        expect(row.title).not.toMatch(/U-W-|U-P-/);
      }
    }
    expect(r.cells.find((c) => c.day === "2026-01-05")?.items.find((x) => x.recordId === "recI1")?.title).toBe("税务-整理票据");
  });
  it("有日期的大事项出现在其计划完成日；已完成带 due 的事项留在该格最后且 done 为 true", () => {
    const r = cal((f) => editRecords(f, ROOT, {
      recC1: { 计划完成时间: "2026-01-08T09:00:00.000+08:00" },
    }, [{
      record_id: "recI16", 标题: "已完成有期", 负责人: ["成员乙"], 协助人: [], 状态: ["完成"],
      一级标签: ["工作"], 二级标签: ["乙公司"], 事项编号: "U-W-00016", 层级: ["事项"], 父事项: [],
      计划完成时间: "2026-01-07T09:00:00.000+08:00", 事项目标完成时间: null, 完成时间: "2026-01-06T09:00:00.000+08:00",
      创建时间: "2026-01-02T09:00:00.000+08:00", 任务属性: ["未完事项"], 跟进节奏: null, 备注: "",
      旧状态: "完结", urgent: false, archived: false,
    }]));
    // C1 due 01-08 09:00+08 → 圣保罗 01-07
    expect(idsOn(r, "2026-01-07")).toContain("recC1");
    expect(r.cells.find((c) => c.day === "2026-01-07")?.items.find((x) => x.recordId === "recC1")).toMatchObject({
      kind: "大事项", title: "年度税务", done: false,
    });
    // I16 due 01-07 09:00+08 → 圣保罗 01-06；与 I4 同格，已完成排最后
    const items = r.cells.find((c) => c.day === "2026-01-06")?.items ?? [];
    expect(items[items.length - 1]).toMatchObject({ recordId: "recI16", done: true, title: "已完成有期" });
    expect(idsOn(r, "2026-01-06")).toContain("recI4");
  });
  it("月视图同格同标题去重（留未完成的）；周视图不去重", () => {
    const patch = (f: Record<string, string>) => editRecords(f, ROOT, {}, [{
      record_id: "recI17", 标题: "税务-报税", 负责人: ["成员乙"], 协助人: [], 状态: ["进行中"],
      一级标签: ["工作"], 二级标签: ["甲公司事项"], 事项编号: "U-W-00017", 层级: ["事项"], 父事项: [{ id: "recC1" }],
      计划完成时间: "2026-01-04T09:00:00.000+08:00", 事项目标完成时间: null, 完成时间: null,
      创建时间: "2026-01-03T09:00:00.000+08:00", 任务属性: ["未完事项"], 跟进节奏: null, 备注: "",
      旧状态: "正常开展中", urgent: false, archived: false,
    }]);
    const month = cal(patch, { mode: "month", anchor: "2026-01" });
    expect(idsOn(month, "2026-01-03")).toEqual(["recI17"]); // 与 I2 同标题「税务-报税」，留较新的未完成 I17
    const week = cal(patch, { mode: "week", anchor: "2026-01-03" }); // 审合时改（A）：01-03 属上周（12-28–01-03），不能用 01-05 那周
    expect([...idsOn(week, "2026-01-03")].sort()).toEqual(["recI17", "recI2"]);
  });
  it("筛选：其他人的四档只有 I2；我的含 I1", () => {
    expect(idsOn(cal(undefined, { who: "others" }), "2026-01-03")).toEqual(["recI2"]);
    expect(idsOn(cal(undefined, { who: "others" }), "2026-01-05")).not.toContain("recI1");
    expect(idsOn(cal(undefined, { who: "mine" }), "2026-01-05")).toContain("recI1");
  });
});
