// a-002-24 乐观更新纯函数：拖动先改本地结果，失败直接用 base 渲染（回原位）；不改 base。
import { describe, expect, it } from "vitest";
import type { FlowResult } from "./contract";
import { optimisticMove, optimisticReorder } from "./contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { IDS } from "../../../tests/fixtures/bc";

const base = () => query(projSnap(), { view: "flow", primary: null, priority: false, who: "all", status: "open" }) as FlowResult;
const groupOf = (r: FlowResult, id: string) => r.groups.find((g) => g.rows.some((x) => x.recordId === id));

describe("a-002-24 optimisticMove / optimisticReorder", () => {
  it("拖进大事项：行出现在目标组、标签跟大事项；原组里没了；counts 不变", () => {
    const b = base();
    const r = optimisticMove(b, { recordId: "recI3", to: { caseId: IDS.C3, primary: "工作", secondary: "乙公司" } }, b.options.cases);
    const g = groupOf(r, "recI3");
    expect(g?.key).toBe("个人|家务|recC3");
    expect(g?.rows.find((x) => x.recordId === "recI3")).toMatchObject({ caseId: IDS.C3, primary: "个人", secondary: "家务" });
    expect(r.rows.filter((x) => x.recordId === "recI3")).toHaveLength(1);
    expect(r.counts).toEqual(b.counts);
  });
  it("目标组不存在 → 新建该组；带 due 时行上日期跟着改", () => {
    const b = base();
    const r = optimisticMove(b, { recordId: "recI3", to: { caseId: null, primary: "工作", secondary: "甲公司事项" }, due: "2026-01-09" }, b.options.cases);
    expect(groupOf(r, "recI3")?.key).toBe("工作|甲公司事项|none");
    expect(r.rows.find((x) => x.recordId === "recI3")?.due).toBe("2026-01-09");
  });
  it("不改 base（回滚 = 直接用 base）", () => {
    const b = base();
    const copy = JSON.parse(JSON.stringify(b));
    optimisticMove(b, { recordId: "recI3", to: { caseId: IDS.C3, primary: "个人", secondary: "家务" } }, b.options.cases);
    optimisticReorder(b, IDS.C3, IDS.C2);
    expect(JSON.parse(JSON.stringify(b))).toEqual(copy);
  });
  it("未知 recordId → 结果与 base 相同", () => {
    const b = base();
    expect(optimisticMove(b, { recordId: "recNope", to: { caseId: null, primary: "工作", secondary: "乙公司" } }, b.options.cases)).toEqual(b);
  });
  it("组排序：C3 放到 C2 前", () => {
    const b = base();
    const ids = optimisticReorder(b, IDS.C3, IDS.C2).groups.map((g) => g.case?.caseId).filter(Boolean);
    expect(ids.indexOf(IDS.C3)).toBeLessThan(ids.indexOf(IDS.C2));
  });
});
