// a-004 大事项解析计划完成时间。人名只用负责人甲。
import { describe, expect, it } from "vitest";
import { parseItem } from "./contract";

describe("a-004 Case.due", () => {
  it("大事项有计划完成时间 → due 为原值", () => {
    const r = parseItem({
      record_id: "recC9", 标题: "有日期的大事项", 层级: ["大事项"], 父事项: [],
      一级标签: ["工作"], 二级标签: ["甲公司事项"], 事项编号: "U-W-00009",
      负责人: ["负责人甲"], 状态: ["进行中"],
      计划完成时间: "2026-01-10T09:00:00.000+08:00",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ caseId: "recC9", name: "有日期的大事项", due: "2026-01-10T09:00:00.000+08:00" });
  });
  it("大事项没有计划完成时间 → due 为 null", () => {
    const r = parseItem({
      record_id: "recC1", 标题: "年度税务", 层级: ["大事项"], 父事项: [],
      一级标签: ["工作"], 二级标签: ["甲公司事项"], 事项编号: "U-W-00001",
      负责人: ["负责人甲"], 状态: ["进行中"],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect("recordId" in r.value).toBe(false);
    expect((r.value as { due?: string | null }).due).toBe(null);
  });
});
