// a-002-03 item.move（拖动）：PRD 3.2「拖动排序」——只移这一条；标签+日期一次校验、一次写入；失败零写入。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, journalOf, okBatch, recOf, world } from "../../../tests/a002/helpers";
import { IDS } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const move = (recordId: string, to: { caseId: string | null; primary: string; secondary: string }, due?: string | null): Op =>
  ({ kind: "item.move", expectRevision: 0, ref: { recordId }, to, ...(due !== undefined ? { due } : {}) });
const DUE = "2026-01-09T09:00:00.000+08:00";

describe("a-002-03 item.move", () => {
  it("临时追加跨二级（不挂大事项）：只改二级，父事项仍空；只写表；日志 update + action move", async () => {
    const { snap } = await world();
    const b = okBatch(plan(move("recI3", { caseId: null, primary: "工作", secondary: "甲公司事项" }), snap));
    expect(recOf(b, "recI3")).toMatchObject({ 一级标签: ["工作"], 二级标签: ["甲公司事项"], 父事项: [] });
    expect(b.entries.map((e) => e.key)).toEqual(["pending"]);
    expect(journalOf(b)).toMatchObject({ type: "update", record_id: "recI3", action: "move" });
  });
  it("成功返回 previous（移动前生效值，撤销用）：未挂大事项取自身标签", async () => {
    const { snap } = await world();
    const r = plan(move("recI3", { caseId: IDS.C2, primary: "工作", secondary: "重点" }, DUE), snap);
    expect(extrasOf(r)["previous"]).toEqual({ primary: "工作", secondary: "乙公司", caseId: null, due: "2026-01-06T07:00:00.000+08:00" });
  });
  it("previous：挂大事项的取大事项的一级/二级（I4 自身 个人/家务，跟 C2 → 工作/重点）", async () => {
    const { snap } = await world();
    const r = plan(move("recI4", { caseId: IDS.C1, primary: "工作", secondary: "甲公司事项" }), snap);
    expect(extrasOf(r)["previous"]).toEqual({ primary: "工作", secondary: "重点", caseId: IDS.C2, due: "2026-01-07T09:00:00.000+08:00" });
  });
  it("拖进大事项并同时改期：一次写入，标签跟大事项、父事项、计划完成时间都在同一 batch；标签不同给 follow_case", async () => {
    const { snap } = await world();
    const r = plan(move("recI3", { caseId: IDS.C2, primary: "工作", secondary: "甲公司事项" }, DUE), snap);
    const rec = recOf(okBatch(r), "recI3");
    expect(rec).toMatchObject({ 父事项: [{ id: IDS.C2 }], 一级标签: ["工作"], 二级标签: ["重点"], 计划完成时间: DUE });
    expect(extrasOf(r)["notices"]).toEqual([{ code: "follow_case" }]);
    expect(journalOf(okBatch(r))["after"]).toMatchObject({ 计划完成时间: DUE, 二级标签: ["重点"] });
  });
  it("只移这一条：编号不变，同链其它环节和大事项记录不动", async () => {
    const { snap } = await world();
    const b = okBatch(plan(move("recI1", { caseId: IDS.C3, primary: "个人", secondary: "家务" }), snap));
    expect(recOf(b, "recI1")).toMatchObject({ 父事项: [{ id: IDS.C3 }], 一级标签: ["个人"], 二级标签: ["家务"], 事项编号: "U-W-00001-002" });
    expect(recOf(b, "recI5")).toMatchObject({ 父事项: [{ id: IDS.C1 }], 一级标签: ["工作"], 二级标签: ["甲公司事项"] });
    expect(recOf(b, IDS.C1)).toMatchObject({ 一级标签: ["工作"], 二级标签: ["甲公司事项"] });
    expect(recOf(b, IDS.C3)).toMatchObject({ 一级标签: ["个人"], 二级标签: ["家务"] });
  });
  it.each([
    ["未完事项拖成不挂大事项（带日期也一样）→ case_required", move("recI1", { caseId: null, primary: "工作", secondary: "乙公司" }, DUE), "case_required"],
    ["二级不在该一级下（日期合法）→ invalid_secondary，日期也不写", move("recI3", { caseId: null, primary: "工作", secondary: "家务" }, DUE), "invalid_secondary"],
    ["拖到不存在的大事项 → not_found", move("recI3", { caseId: "recNope", primary: "工作", secondary: "乙公司" }), "not_found"],
    ["已删除的事项 → not_found", move("recI7", { caseId: IDS.C2, primary: "工作", secondary: "重点" }), "not_found"],
    ["无节奏且清空日期 → due_required（标签合法也整单拒绝）", move("recI3", { caseId: null, primary: "工作", secondary: "甲公司事项" }, null), "due_required"],
    ["位置和日期都没变 → unchanged", move("recI3", { caseId: null, primary: "工作", secondary: "乙公司" }), "unchanged"],
  ])("反例：%s", async (_n, op, code) => {
    const { snap } = await world();
    const r = plan(op, snap);
    expect(codeOf(r)).toBe(code);
    expect(r.ok).toBe(false);
  });
  it("失败时 store 层零写入：表文件哈希不变", async () => {
    const { repo, files } = await world();
    const before = await files.read("99-System/bigcase-bcm2-sandbox/data/tables/GBOT多维表格-未完事项管理清单.json");
    const res = await repo.commit((locked) => {
      const r = plan(move("recI1", { caseId: null, primary: "工作", secondary: "乙公司" }, DUE), locked);
      return r.ok && r.batch ? { ok: true, value: r.batch } : { ok: false, code: "io_failed" };
    });
    expect(res.ok).toBe(false);
    expect(await files.read("99-System/bigcase-bcm2-sandbox/data/tables/GBOT多维表格-未完事项管理清单.json")).toBe(before);
  });
});
