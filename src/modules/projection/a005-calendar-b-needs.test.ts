// a-005 日历增量：例行 localDay、大事项 colorKey、当天列表 list:"both"。不破坏 0.0.4 的 open/done 形状。
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

function patchRoutineShanghai(files: Record<string, string>): void {
  const p = `${ROOT}/tables/GBOT多维表格-例行管理事项.json`;
  const doc = JSON.parse(files[p]!) as { records: unknown[] };
  doc.records = [{
    record_id: "recR5", 事项: "跨区动作", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: [], 协助人: [], 状态: [],
    例行规则: [{
      v: 330, id: "recR5#0", kind: "daily", cycle: { kind: "every", every: 1, unit: "day" },
      text: "每天 00:30：巡检", time: "00:30", start: "2026-01-06", action: "巡检",
      owners: ["负责人甲"], helpers: [], tz: "Asia/Shanghai",
    }],
  }];
  files[p] = JSON.stringify(doc);
}

const spec = (o: Partial<CalendarSpec> = {}): CalendarSpec =>
  ({ view: "calendar", who: "all", mode: "month", anchor: "2026-01", ...o });
const cal = (patch?: (f: Record<string, string>) => void, o?: Partial<CalendarSpec>) =>
  query(projSnap(patch), spec(o)) as CalendarResult;

describe("a-005 日历 localDay / colorKey / list both", () => {
  it("上海 2026-01-06 00:30 的发生日落在圣保罗 01-05 格，chip 与 fixed 的 localDay 仍是 2026-01-06", () => {
    const r = cal(patchRoutineShanghai, { selected: "2026-01-05", list: "open" });
    const chip = r.cells.find((c) => c.day === "2026-01-05")?.routines.find((x) => x.actId === "recR5#0");
    expect(chip?.localDay).toBe("2026-01-06");
    // 次日上海 00:30 会落到圣保罗 01-06 格，那是另一次发生，localDay 应为 01-07，而不是同一条 01-06。
    expect(r.cells.find((c) => c.day === "2026-01-06")?.routines.find((x) => x.actId === "recR5#0")?.localDay).toBe("2026-01-07");
    const row = r.selected.fixed.find((x) => x.actId === "recR5#0");
    expect(row?.localDay).toBe("2026-01-06");
  });
  it("当天列表大事项行带 colorKey，与同组一级二级一致", () => {
    const r = cal((f) => editRecords(f, ROOT, {
      recC1: { 计划完成时间: "2026-01-08T09:00:00.000+08:00" },
    }), { selected: "2026-01-07", list: "open" });
    const row = r.selected.cases.find((x) => x.caseId === "recC1");
    expect(typeof row?.colorKey).toBe("string");
    expect((row?.colorKey ?? "").length).toBeGreaterThan(0);
    const opt = r.options.cases.find((x) => x.caseId === "recC1");
    expect(opt?.colorKey).toBe(row?.colorKey);
  });
  it("list:both 一次给出未完成和已完成；items/cases/fixed 仍是未完成侧；open/done 不带 done* 键", () => {
    const both = cal((f) => editRecords(f, ROOT, {}, [{
      record_id: "recI16", 标题: "已完成有期", 负责人: ["成员乙"], 协助人: [], 状态: ["完成"],
      一级标签: ["工作"], 二级标签: ["乙公司"], 事项编号: "U-W-00016", 层级: ["事项"], 父事项: [],
      计划完成时间: "2026-01-07T09:00:00.000+08:00", 事项目标完成时间: null, 完成时间: "2026-01-06T09:00:00.000+08:00",
      创建时间: "2026-01-02T09:00:00.000+08:00", 任务属性: ["未完事项"], 跟进节奏: null, 备注: "",
      旧状态: "完结", urgent: false, archived: false,
    }]), { selected: "2026-01-06", list: "both" });
    expect(both.selected.list).toBe("both");
    expect(both.selected.items.some((x) => x.recordId === "recI4")).toBe(true);
    expect(both.selected.items.some((x) => x.recordId === "recI16")).toBe(false);
    expect(both.selected.doneItems?.some((x) => x.recordId === "recI16")).toBe(true);
    expect(both.selected.doneItems?.some((x) => x.recordId === "recI4")).toBe(false);
    const openOnly = cal(undefined, { selected: "2026-01-05", list: "open" });
    expect(openOnly.selected.list).toBe("open");
    expect(openOnly.selected).not.toHaveProperty("doneItems");
    expect(openOnly.selected).not.toHaveProperty("doneCases");
    expect(openOnly.selected).not.toHaveProperty("doneFixed");
  });
});
