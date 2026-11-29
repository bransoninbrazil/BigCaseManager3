// a-002-04b case.reorder：写 case-order.json ids；用 reorderIds（02）与 defaultViewCaseIds/mergeCaseOrder（04a）。缺文件只在第一次 reorder 时用 seed（或 0.0.1 默认视图顺序）起文件。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, editRecords, fieldOf, journalOf, okBatch, textOf, world } from "../../../tests/a002/helpers";
import { IDS, SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const reorder = (caseId: string, beforeCaseId: string | null, seed?: string[]): Op => ({ kind: "case.reorder", expectRevision: 0, caseId, beforeCaseId, ...(seed ? { seed } : {}) });

describe("a-002-04b case.reorder", () => {
  it("C1 放到 C2 前：ids [C1,C2,C3]，seq 1→2，只写 caseOrder", async () => {
    const { snap } = await world();
    const b = okBatch(plan(reorder(IDS.C1, IDS.C2), snap));
    expect(b.entries.map((e) => [e.key, e.expectSeq])).toEqual([["caseOrder", 1]]);
    expect(textOf(b, "caseOrder")).toMatchObject({ schema: "bigcase-case-order/v1", seq: 2, ids: [IDS.C1, IDS.C2, IDS.C3] });
    expect(journalOf(b)).toMatchObject({ type: "update", action: "reorder" });
  });
  it("beforeCaseId=null → 放末尾", async () => {
    const { snap } = await world();
    expect(textOf(okBatch(plan(reorder(IDS.C2, null), snap)), "caseOrder").ids).toEqual([IDS.C1, IDS.C3, IDS.C2]);
  });
  it("缺 case-order.json + seed：用 seed 起文件（expectSeq=null）再移动", async () => {
    const { snap } = await world((f) => { delete f[`${SANDBOX}/case-order.json`]; });
    const b = okBatch(plan(reorder(IDS.C1, IDS.C3, [IDS.C2, IDS.C3, IDS.C1]), snap));
    expect(b.entries).toHaveLength(1);
    expect(b.entries[0]).toMatchObject({ key: "caseOrder", expectSeq: null });
    expect(textOf(b, "caseOrder")).toMatchObject({ schema: "bigcase-case-order/v1", seq: 1, ids: [IDS.C2, IDS.C1, IDS.C3] });
  });
  it("缺文件 + seed 不全：seed 在前，缺的按 0.0.1 默认视图顺序补在后", async () => {
    const { snap } = await world((f) => { delete f[`${SANDBOX}/case-order.json`]; });
    expect(textOf(okBatch(plan(reorder(IDS.C1, null, [IDS.C3]), snap)), "caseOrder").ids).toEqual([IDS.C3, IDS.C2, IDS.C1]);
  });
  it("缺文件且没给 seed：按 0.0.1 flow 默认视图（未完成/全部）的大事项组顺序起文件，不是表序", async () => {
    // I4 改到最早到期 → 0.0.1 默认视图组序 C2、C1、C3（表序是 C1、C2、C3）
    const { snap } = await world((f) => {
      delete f[`${SANDBOX}/case-order.json`];
      editRecords(f, SANDBOX, { recI4: { 计划完成时间: "2026-01-01T09:00:00.000+08:00" } });
    });
    expect(textOf(okBatch(plan(reorder(IDS.C3, IDS.C1), snap)), "caseOrder").ids).toEqual([IDS.C2, IDS.C3, IDS.C1]);
  });
  it("文件已存在时 seed 忽略（只在第一次起文件时用）", async () => {
    const { snap } = await world();
    expect(textOf(okBatch(plan(reorder(IDS.C1, IDS.C2, [IDS.C3, IDS.C2, IDS.C1]), snap)), "caseOrder").ids).toEqual([IDS.C1, IDS.C2, IDS.C3]);
  });
  it("未知 caseId / beforeCaseId → not_found（field 分别 caseId / beforeCaseId）", async () => {
    const { snap } = await world();
    const a = plan(reorder("recNope", IDS.C1), snap);
    const b = plan(reorder(IDS.C1, "recNope"), snap);
    expect([codeOf(a), fieldOf(a)]).toEqual(["not_found", "caseId"]);
    expect([codeOf(b), fieldOf(b)]).toEqual(["not_found", "beforeCaseId"]);
  });
  it("位置没变 → unchanged", async () => {
    const { snap } = await world();
    expect(codeOf(plan(reorder(IDS.C2, IDS.C1), snap))).toBe("unchanged");
  });
});
