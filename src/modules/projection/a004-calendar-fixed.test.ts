// a-004 日历例行圆点与当天列表下区日常。内存字段按脱敏示例，不用真名。工作日圆点出现在设备日；日常格子只落计划完成日，当天列表下区每天出现直到完成。
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const spec = (o: Partial<CalendarSpec> = {}): CalendarSpec =>
  ({ view: "calendar", who: "all", mode: "month", anchor: "2026-01", ...o });
const SUN = {
  text: "周日 18:00：问负责人要本周周目标", kind: "weekly_6", time: "18:00", v: 330, id: "recR1#0",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [7] }, start: "2026-01-01",
  action: "问负责人要本周周目标", owners: ["负责人甲"], helpers: [], person_ids: { owners: ["p_001"], helpers: [] },
  tz: "America/Sao_Paulo",
};
const WORK = {
  text: "工作日 18:00：提示填表人填日报", kind: "workdays", time: "18:00", v: 330, id: "recR1#2",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] }, start: "2026-01-01",
  action: "提示填表人填日报", owners: ["负责人乙"], helpers: [], person_ids: { owners: ["p_002"], helpers: [] },
  tz: "America/Sao_Paulo",
};
function patchTables(files: Record<string, string>): void {
  const routinePath = `${ROOT}/tables/GBOT多维表格-例行管理事项.json`;
  const dailyPath = `${ROOT}/tables/GBOT多维表格-下属日常工作清单-工程.json`;
  const routine = JSON.parse(files[routinePath]!) as { records: unknown[] };
  routine.records = [{
    record_id: "recR1", 事项: "每日收尾清单", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: ["负责人甲"], 协助人: [], 状态: [], 例行规则: [SUN, WORK],
  }];
  files[routinePath] = JSON.stringify(routine);
  const daily = JSON.parse(files[dailyPath]!) as { records: unknown[] };
  daily.records = [{
    record_id: "recD1", 小事项: "税务-核对底稿", 未完编号: "U-W-00001-002", 大事项: "年度税务",
    负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: "2026-01-08",
  }];
  files[dailyPath] = JSON.stringify(daily);
}
const cal = (o?: Partial<CalendarSpec>, patch: (f: Record<string, string>) => void = patchTables) =>
  query(projSnap(patch), spec(o)) as CalendarResult;

describe("a-004 calendar 例行圆点与日常", () => {
  it("工作日动作在周一至周五出圆点，周日动作只在周日；例行不进格子事项列表", () => {
    const r = cal({ mode: "week", anchor: "2026-01-05" });
    const cell = (d: string) => r.cells.find((c) => c.day === d);
    expect(cell("2026-01-04")?.routineDot).toBe(true);  // 周日动作
    expect(cell("2026-01-04")?.routines.some((x) => x.actId === "recR1#0")).toBe(true);
    expect(cell("2026-01-04")?.routines.some((x) => x.actId === "recR1#2")).toBe(false);
    expect(cell("2026-01-05")?.routineDot).toBe(true);
    expect(cell("2026-01-05")?.routines.some((x) => x.actId === "recR1#2")).toBe(true);
    expect(cell("2026-01-04")?.routines.find((x) => x.actId === "recR1#0")).toMatchObject({
      ruleText: "每周日", startDay: "2026-01-01",
    });
    expect(cell("2026-01-05")?.routines.find((x) => x.actId === "recR1#2")).toMatchObject({
      ruleText: "工作日", startDay: "2026-01-01",
    });
    expect(cell("2026-01-10")?.routineDot).toBe(false); // 周六
    for (const c of r.cells) {
      expect(c.items.some((x) => x.kind === "daily" && x.recordId === "recR1")).toBe(false);
      expect(c.items.some((x) => x.recordId === "recR1")).toBe(false);
    }
  });
  it("日常只落在计划完成日 2026-01-08 的格子，不落其它天", () => {
    const r = cal();
    const on8 = r.cells.find((c) => c.day === "2026-01-08")?.items ?? [];
    expect(on8.some((x) => x.kind === "daily" && x.recordId === "recD1" && x.title === "税务-核对底稿")).toBe(true);
    expect(r.cells.find((c) => c.day === "2026-01-05")?.items.some((x) => x.recordId === "recD1")).toBe(false);
  });
  it("当天列表下区：开着的日常每天出现；今天可打卡，非今天 checkable 为 false", () => {
    const today = cal({ selected: "2026-01-05", list: "open" });
    expect(today.selected.day).toBe("2026-01-05");
    const d1today = today.selected.fixed.find((x) => x.rowId === "recD1");
    expect(d1today).toMatchObject({ kind: "daily", recordId: "recD1", actId: null, checkable: true, mark: null });
    const work = today.selected.fixed.find((x) => x.rowId === "recR1#2" || x.actId === "recR1#2");
    expect(work).toMatchObject({ kind: "routine", checkable: true, ruleText: "工作日", startDay: "2026-01-01" });
    expect(d1today).toMatchObject({ ruleText: "", startDay: null });
    // 夹具现在圣保罗 12:00，工作日动作 18:00，今天 nextTime 只取此刻之后
    expect(today.selected.nextTime).toBe("18:00");
    const next = cal({ selected: "2026-01-06", list: "open" });
    expect(next.selected.fixed.find((x) => x.rowId === "recD1")).toMatchObject({ checkable: false, ruleText: "", startDay: null });
    expect(next.selected.fixed.some((x) => x.actId === "recR1#2")).toBe(true);
    expect(next.selected.nextTime).toBe("18:00");
  });
});
