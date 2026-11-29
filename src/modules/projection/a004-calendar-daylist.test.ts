// a-004 当天列表上区用 ItemRow / CaseRow，并给出 open/done 计数。夹具人名已脱敏。
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const spec = (o: Partial<CalendarSpec> = {}): CalendarSpec =>
  ({ view: "calendar", who: "all", mode: "month", anchor: "2026-01", ...o });
const cal = (patch?: (f: Record<string, string>) => void, o?: Partial<CalendarSpec>) =>
  query(projSnap(patch), spec(o)) as CalendarResult;

describe("a-004 calendar 当天列表 ItemRow / CaseRow / counts", () => {
  it("选中今天，上区 items 是 ItemRow（含 recI1 的 name/revision/short），cases 为空", () => {
    const r = cal(undefined, { selected: "2026-01-05", list: "open" });
    const i1 = r.selected.items.find((x) => x.recordId === "recI1");
    expect(i1).toMatchObject({ recordId: "recI1", name: "税务-整理票据", revision: 1, kind: "未完事项" });
    expect(typeof i1?.short).toBe("string");
    expect(typeof i1?.work).toBe("string");
    expect(typeof i1?.colorKey).toBe("string");
    expect(r.selected.cases).toEqual([]);
    expect(r.selected.counts.open).toBe(r.selected.items.length);
    expect(r.selected.counts.done).toBe(0);
  });
  it("有 due 的大事项进 cases；已完成带 due 的事项进 list:done，counts 同时给两边", () => {
    const r = cal((f) => editRecords(f, ROOT, {
      recC1: { 计划完成时间: "2026-01-08T09:00:00.000+08:00" },
    }, [{
      record_id: "recI16", 标题: "已完成有期", 负责人: ["成员乙"], 协助人: [], 状态: ["完成"],
      一级标签: ["工作"], 二级标签: ["乙公司"], 事项编号: "U-W-00016", 层级: ["事项"], 父事项: [],
      计划完成时间: "2026-01-07T09:00:00.000+08:00", 事项目标完成时间: null, 完成时间: "2026-01-06T09:00:00.000+08:00",
      创建时间: "2026-01-02T09:00:00.000+08:00", 任务属性: ["未完事项"], 跟进节奏: null, 备注: "",
      旧状态: "完结", urgent: false, archived: false,
    }]), { selected: "2026-01-07", list: "open" });
    // C1 due 01-08 09:00+08 → 圣保罗 01-07
    expect(r.selected.cases.find((x) => x.caseId === "recC1")).toMatchObject({
      caseId: "recC1", name: "年度税务", revision: 1,
    });
    expect(r.selected.items.some((x) => x.recordId === "recC1")).toBe(false);
    const doneDay = cal((f) => editRecords(f, ROOT, {}, [{
      record_id: "recI16", 标题: "已完成有期", 负责人: ["成员乙"], 协助人: [], 状态: ["完成"],
      一级标签: ["工作"], 二级标签: ["乙公司"], 事项编号: "U-W-00016", 层级: ["事项"], 父事项: [],
      计划完成时间: "2026-01-07T09:00:00.000+08:00", 事项目标完成时间: null, 完成时间: "2026-01-06T09:00:00.000+08:00",
      创建时间: "2026-01-02T09:00:00.000+08:00", 任务属性: ["未完事项"], 跟进节奏: null, 备注: "",
      旧状态: "完结", urgent: false, archived: false,
    }]), { selected: "2026-01-06", list: "done" });
    // I16 → 圣保罗 01-06，与 I4 同格
    expect(doneDay.selected.items.find((x) => x.recordId === "recI16")).toMatchObject({
      recordId: "recI16", name: "已完成有期", status: "完成",
    });
    expect(doneDay.selected.items.some((x) => x.recordId === "recI4")).toBe(false);
    expect(doneDay.selected.counts.open).toBeGreaterThanOrEqual(1); // I4
    expect(doneDay.selected.counts.done).toBeGreaterThanOrEqual(1); // I16
  });
  it("同一格月去重后不会出现相同 recordId 两次", () => {
    const r = cal();
    for (const cell of r.cells) {
      const keys = cell.items.map((x) => `${x.kind}:${x.recordId}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
