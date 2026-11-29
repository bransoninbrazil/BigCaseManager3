// a-002-13 catalog.secondary.rename：PRD 3.4——未完成同步改、已完成保留原文字（除非所属大事项一并调整，A 默认 10）。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, editRecords, extrasOf, journalOf, okBatch, recOf, textOf, world } from "../../../tests/a002/helpers";
import { IDS, SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const rename = (primary: string, from: string, to: string): Op => ({ kind: "catalog.secondary.rename", expectRevision: 0, primary, from, to });
const loose = (id: string, status: string) => ({
  record_id: id, 标题: `散-${id}`, 负责人: ["成员甲"], 协助人: [], 状态: [status], 一级标签: ["工作"], 二级标签: ["甲公司事项"], 事项编号: "",
  层级: ["事项"], 父事项: [], 计划完成时间: "2026-01-09", 事项目标完成时间: null, 完成时间: status === "完成" ? "2026-01-03T09:00:00.000+08:00" : null,
  创建时间: "2026-01-01T09:00:00.000+08:00", 任务属性: ["临时追加事项"], 跟进节奏: null, 备注: "", 旧状态: "", urgent: false, archived: false,
});
const withLoose = (f: Record<string, string>) => editRecords(f, SANDBOX, {}, [loose("recX1", "进行中"), loose("recX2", "完成")]);

describe("a-002-13 catalog.secondary.rename", () => {
  it("categories.json 原位改名；同一 batch 改表", async () => {
    const { snap } = await world(withLoose);
    const b = okBatch(plan(rename("工作", "甲公司事项", "甲司"), snap));
    expect(textOf(b, "categories").primaries["工作"]).toEqual(["甲司", "重点", "乙公司"]);
    expect(b.entries.map((e) => e.key).sort()).toEqual(["categories", "pending"]);
    expect(journalOf(b)).toMatchObject({ type: "catalog", after: { kind: "secondary.rename", primary: "工作", from: "甲公司事项", to: "甲司" } });
  });
  it("挂该二级的大事项及其子事项（含已完成/已取消）都改；已删除的不动", async () => {
    const { snap } = await world(withLoose);
    const b = okBatch(plan(rename("工作", "甲公司事项", "甲司"), snap));
    for (const id of [IDS.C1, "recI1", "recI5", "recI6", "recI14"]) expect(recOf(b, id)["二级标签"]).toEqual(["甲司"]);
    expect(recOf(b, "recI7")["二级标签"]).toEqual(["甲公司事项"]);
  });
  it("未挂大事项：未完成改，已完成保留原文字；affected 列出改到的", async () => {
    const { snap } = await world(withLoose);
    const r = plan(rename("工作", "甲公司事项", "甲司"), snap);
    const b = okBatch(r);
    expect(recOf(b, "recX1")["二级标签"]).toEqual(["甲司"]);
    expect(recOf(b, "recX2")["二级标签"]).toEqual(["甲公司事项"]);
    const affected = extrasOf(r)["affected"] as string[];
    expect(affected).toEqual(expect.arrayContaining([IDS.C1, "recI1", "recX1"]));
    expect(affected).not.toContain("recX2");
    expect(affected).not.toContain("recI7");
  });
  it.each([
    ["改成同一级下已有名 → name_taken", rename("工作", "甲公司事项", "乙公司"), "name_taken"],
    ["保留名 → validation_failed", rename("工作", "甲公司事项", "新建"), "validation_failed"],
    ["改成未分二级 → validation_failed", rename("工作", "甲公司事项", "未分二级"), "validation_failed"],
    ["原名不存在 → not_found", rename("工作", "不存在", "甲司"), "not_found"],
    ["一级不存在 → invalid_primary", rename("不存在的一级", "甲公司事项", "甲司"), "invalid_primary"],
    ["同名 → unchanged", rename("工作", "甲公司事项", "甲公司事项"), "unchanged"],
  ])("反例：%s", async (_n, op, code) => {
    const { snap } = await world();
    expect(codeOf(plan(op, snap))).toBe(code);
  });
});
