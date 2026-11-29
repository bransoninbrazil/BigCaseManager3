// a-002-09 item.setWhole（整体完成/取消）：同链（D6 链规则）全部未归档、未关闭事项一起改（A 默认 3）。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, editRecords, extrasOf, hasKey, journalOf, okBatch, recOf, textOf, world } from "../../../tests/a002/helpers";
import { SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const NOW8 = "2026-01-05T23:00:00.000+08:00";
const whole = (recordId: string, status: "完成" | "取消"): Op => ({ kind: "item.setWhole", expectRevision: 0, ref: { recordId }, status });

describe("a-002-09 item.setWhole", () => {
  it("整体完成 recC1|税务：I1/I2/I8 都完成；已完成/已取消/已删除不动；每条 day-marks 记原状态", async () => {
    const { snap } = await world();
    const r = plan(whole("recI1", "完成"), snap);
    const b = okBatch(r);
    for (const id of ["recI1", "recI2", "recI8"]) expect(recOf(b, id)).toMatchObject({ 状态: ["完成"], 旧状态: "完结", 完成时间: NOW8 });
    expect(recOf(b, "recI5")).toMatchObject({ 完成时间: "2026-01-02T09:00:00.000+08:00" });
    expect(recOf(b, "recI6")).toMatchObject({ 状态: ["取消"] });
    expect(recOf(b, "recI7")).toMatchObject({ 状态: ["取消"], archived: true });
    // 撤销 = 对 affected 逐条 item.uncomplete（每条 day-marks 有原状态）
    expect([...(extrasOf(r)["affected"] as string[])].sort()).toEqual(["recI1", "recI2", "recI8"]);
    const marks = textOf(b, "dayMarks").marks as { recordId: string; prev: { 状态: unknown } }[];
    expect(marks.find((m) => m.recordId === "recI2")?.prev.状态).toEqual(["延期"]);
    expect(marks.find((m) => m.recordId === "recI1")?.prev.状态).toEqual(["进行中"]);
    expect(journalOf(b)).toMatchObject({ type: "set_status", action: "whole" });
    expect([...(journalOf(b)["item_ids"] as string[])].sort()).toEqual(["recI1", "recI2", "recI8"]);
  });
  it("整体取消 recC3|家：I9/I12 取消（旧状态 停止，完成时间空），I13 已完成不动，不写 day-marks", async () => {
    const { snap } = await world();
    const b = okBatch(plan(whole("recI9", "取消"), snap));
    for (const id of ["recI9", "recI12"]) expect(recOf(b, id)).toMatchObject({ 状态: ["取消"], 旧状态: "停止", 完成时间: null });
    expect(recOf(b, "recI13")).toMatchObject({ 状态: ["完成"] });
    expect(hasKey(b, "dayMarks")).toBe(false);
  });
  it("取消也返回 affected（0.0.2 不给撤销，仅供界面提示）", async () => {
    const { snap } = await world();
    expect([...(extrasOf(plan(whole("recI9", "取消"), snap))["affected"] as string[])].sort()).toEqual(["recI12", "recI9"]);
  });
  it("未挂大事项：链 = 一级|二级|简称或标题，只改自己", async () => {
    const { snap } = await world();
    const r = plan(whole("recI3", "完成"), snap);
    expect(extrasOf(r)["affected"]).toEqual(["recI3"]);
  });
  it("从已完成的那条发起也按整链：recI10 → recI4", async () => {
    const { snap } = await world();
    expect(extrasOf(plan(whole("recI10", "完成"), snap))["affected"]).toEqual(["recI4"]);
  });
  it("链里没有可改的 → unchanged", async () => {
    const { snap } = await world((f) => editRecords(f, SANDBOX, { recI4: { 状态: ["完成"], 完成时间: "2026-01-04T09:00:00.000+08:00", 旧状态: "完结" } }));
    expect(codeOf(plan(whole("recI10", "完成"), snap))).toBe("unchanged");
  });
});
