// a-002-05 item.completeStage（完成本环节）：PRD 3.2「环节」、data-api-002 §1.3。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, fieldOf, journalOf, okBatch, recOf, recsOf, textOf, world } from "../../../tests/a002/helpers";
import { IDS, RECORDS } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const NOW8 = "2026-01-05T23:00:00.000+08:00";
const stage = (recordId: string, next?: Extract<Op, { kind: "item.completeStage" }>["next"]): Op =>
  ({ kind: "item.completeStage", expectRevision: 0, ref: { recordId }, ...(next ? { next } : {}) });
const oldIds = new Set(RECORDS.map((r) => r.record_id));
const newRecs = (b: Parameters<typeof recsOf>[0]) => recsOf(b).filter((r) => !oldIds.has(r.record_id));

describe("a-002-05 item.completeStage", () => {
  it("有节奏（每周二）：本条完成 + day-marks 记原状态 + 生成下一环节（同一 batch）", async () => {
    const { snap } = await world();
    const r = plan(stage("recI1"), snap);
    const b = okBatch(r);
    expect(recOf(b, "recI1")).toMatchObject({ 状态: ["完成"], 完成时间: NOW8, 旧状态: "完结" });
    expect(textOf(b, "dayMarks").marks.at(-1)).toMatchObject({ kind: "done", recordId: "recI1", prev: { 状态: ["进行中"] } });
    const added = newRecs(b);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      标题: "税务-整理票据", 父事项: [{ id: IDS.C1 }], 一级标签: ["工作"], 二级标签: ["甲公司事项"], 负责人: ["成员甲"],
      状态: ["未开始"], 旧状态: "未启动", 跟进节奏: "每周二", 计划完成时间: "2026-01-06T09:00:00.000+08:00",
      事项编号: "U-W-00001-009", 创建时间: NOW8, urgent: false, 备注: "", archived: false, 层级: ["事项"], 任务属性: ["未完事项"], 完成时间: null,
    });
    // 撤销 = item.uncomplete 本条 + item.delete created.recordId（data-api §1.7）
    expect(extrasOf(r)).toMatchObject({ created: { recordId: added[0]!.record_id }, stage: { ended: false } });
    expect(journalOf(b)).toMatchObject({ type: "complete", record_id: "recI1", action: "stage", next_record_id: added[0]!.record_id });
  });
  it("next.due / next.work 覆盖：日期用给的，具体工作改名（简称不变仍同链）", async () => {
    const { snap } = await world();
    const b = okBatch(plan(stage("recI1", { due: "2026-01-20T10:00:00.000+08:00", work: "复核" }), snap));
    expect(newRecs(b)[0]).toMatchObject({ 标题: "税务-复核", 计划完成时间: "2026-01-20T10:00:00.000+08:00" });
  });
  it("节奏「完成」（next.rhythm）→ 整件结束：只完成本条，不生成；stage.ended=true", async () => {
    const { snap } = await world();
    const r = plan(stage("recI1", { rhythm: "完成" }), snap);
    expect(newRecs(okBatch(r))).toHaveLength(0);
    expect(recOf(okBatch(r), "recI1")).toMatchObject({ 状态: ["完成"] });
    expect(extrasOf(r)["stage"]).toEqual({ ended: true });
    expect(extrasOf(r)["created"]).toBeUndefined(); // 撤销只需 item.uncomplete 本条
  });
  it("无节奏（recI3）→ 整件结束", async () => {
    const { snap } = await world();
    const r = plan(stage("recI3"), snap);
    expect(newRecs(okBatch(r))).toHaveLength(0);
    expect(extrasOf(r)["stage"]).toEqual({ ended: true });
  });
  it("节奏认不出且没给 next.due → due_required（field next.due），整单不写", async () => {
    const { snap } = await world();
    const r = plan(stage("recI1", { rhythm: "看情况" }), snap);
    expect([codeOf(r), fieldOf(r)]).toEqual(["due_required", "next.due"]);
  });
  it("节奏认不出但给了 next.due → 照常生成", async () => {
    const { snap } = await world();
    const b = okBatch(plan(stage("recI1", { rhythm: "看情况", due: "2026-01-08" }), snap));
    expect(newRecs(b)[0]).toMatchObject({ 跟进节奏: "看情况", 计划完成时间: "2026-01-08" });
  });
  it("已完成 → unchanged；已删除 → not_found", async () => {
    const { snap } = await world();
    expect(codeOf(plan(stage("recI5"), snap))).toBe("unchanged");
    expect(codeOf(plan(stage("recI7"), snap))).toBe("not_found");
  });
});
