// a-005 日常新建必须挂大事项，不写 caseId 列；整组删除只删日常；排序不改 case-order。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, hasKey, okBatch, textOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);

function withDaily(files: Record<string, string>, records: unknown[], order?: { groups: string[]; items: Record<string, string[]> }): void {
  const key = Object.keys(files).find((k) => k.endsWith("下属日常工作清单-工程.json"));
  if (key === undefined) throw new Error("no daily table");
  const doc = JSON.parse(files[key]!) as { records: unknown[] };
  doc.records = records;
  files[key] = JSON.stringify(doc);
  if (order !== undefined) {
    const home = key.replace(/\/tables\/.*$/, "");
    files[`${home}/daily-order.json`] = JSON.stringify({ schema: "bigcase-daily-order/v1", seq: 1, ...order });
  }
}

const recD1 = {
  record_id: "recD1", 小事项: "税务-核对底稿", 未完编号: "U-W-00001-002", 大事项: "年度税务",
  负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: "2026-01-08",
};
const recD4 = {
  record_id: "recD4", 小事项: "乙-周报摘抄", 未完编号: "", 大事项: "乙公司项目",
  负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["重点"],
  进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: null,
};
const loose = {
  record_id: "recD3", 小事项: "未挂的杂事", 未完编号: "", 大事项: "",
  负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["个人"], 二级标签: ["家务"],
  进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: null,
};

describe("a-005 daily 页写入", () => {
  it("新建必须挂大事项，磁盘写「大事项」标题，不写 caseId；缺大事项 → case_required", async () => {
    const { snap } = await world();
    const b = okBatch(plan({
      kind: "daily.create", expectRevision: 0,
      input: { caseId: "recC1", name: "税务-核对底稿", owners: ["负责人甲"], helpers: [], primary: "工作", secondary: "甲公司事项" },
    }, snap));
    expect(hasKey(b, "daily")).toBe(true);
    expect(hasKey(b, "caseOrder")).toBe(false);
    const recs = textOf(b, "daily").records as Record<string, unknown>[];
    const created = recs.find((r) => r["小事项"] === "税务-核对底稿")!;
    expect(created["大事项"]).toBe("年度税务");
    expect(created).not.toHaveProperty("caseId");
    expect(created["未完编号"] === undefined || created["未完编号"] === "" || created["未完编号"] === null).toBe(true);
    expect(codeOf(plan({
      kind: "daily.create", expectRevision: 0,
      input: { caseId: "recCX", name: "无主", owners: [], helpers: [], primary: "工作", secondary: "甲公司事项" },
    }, snap))).toBe("case_required");
  });
  it("跨组改挂改「大事项」文字；reorder 不写 case-order；previous.daily / previous.order 带上", async () => {
    const { snap } = await world((f) => withDaily(f, [recD1], { groups: ["recC1"], items: { recC1: ["recD1"] } }));
    const moved = okBatch(plan({
      kind: "daily.move", expectRevision: 0, ref: { recordId: "recD1" }, to: { caseId: "recC2" },
    }, snap));
    const recs = textOf(moved, "daily").records as Record<string, unknown>[];
    expect(recs.find((r) => r.record_id === "recD1")?.["大事项"]).toBe("乙公司项目");
    expect(hasKey(moved, "caseOrder")).toBe(false);
    expect(extrasOf(plan({
      kind: "daily.move", expectRevision: 0, ref: { recordId: "recD1" }, to: { caseId: "recC2" },
    }, snap)).previous).toMatchObject({ daily: { recordId: "recD1", caseId: "recC1" } });
  });
  it("整组删除只删该组日常、不删大事项；caseId null 删未挂组；kind daily-group", async () => {
    const { snap } = await world((f) => withDaily(f, [recD1, recD4, loose]));
    const b = okBatch(plan({ kind: "daily.groupDelete", expectRevision: 0, caseId: "recC1" }, snap));
    expect(hasKey(b, "pending")).toBe(false);
    const recs = textOf(b, "daily").records as { record_id: string }[];
    expect(recs.map((r) => r.record_id)).toEqual(["recD4", "recD3"]);
    expect(textOf(b, "trash").entries.some((e: { kind: string }) => e.kind === "daily-group")).toBe(true);
    expect(extrasOf(plan({ kind: "daily.groupDelete", expectRevision: 0, caseId: "recC1" }, snap)).trashId).toBeTruthy();

    const looseDel = okBatch(plan({ kind: "daily.groupDelete", expectRevision: 0, caseId: null }, snap));
    const left = (textOf(looseDel, "daily").records as { record_id: string }[]).map((r) => r.record_id);
    expect(left).not.toContain("recD3");
    expect(left).toContain("recD1");
  });
it("daily.groupReorder 只写 daily-order.groups，不改 case-order；未挂组不能插到前面", async () => {
    const { snap } = await world((f) => withDaily(f, [recD1, recD4], { groups: ["recC1", "recC2"], items: { recC1: ["recD1"], recC2: ["recD4"] } }));
    const b = okBatch(plan({ kind: "daily.groupReorder", expectRevision: 0, caseId: "recC2", beforeCaseId: "recC1" }, snap));
    expect(hasKey(b, "dailyOrder")).toBe(true);
    expect(hasKey(b, "caseOrder")).toBe(false);
    expect(textOf(b, "dailyOrder").groups).toEqual(["recC2", "recC1"]);
    expect(codeOf(plan({ kind: "daily.groupReorder", expectRevision: 0, caseId: "", beforeCaseId: "recC1" }, snap))).toBe("validation_failed");
  });
  it("daily.groupReorder 的 previous.order.groups 为改前已挂组序", async () => {
    const { snap } = await world((f) => withDaily(f, [recD1, recD4], { groups: ["recC1", "recC2"], items: { recC1: ["recD1"], recC2: ["recD4"] } }));
    const extras = extrasOf(plan({ kind: "daily.groupReorder", expectRevision: 0, caseId: "recC2", beforeCaseId: "recC1" }, snap));
    expect(extras.previous).toMatchObject({ order: { groups: ["recC1", "recC2"] } });
  });
  it("daily.move 可带 beforeRecordId 一次插入目标组；省略则追加末尾", async () => {
    const recD5 = { ...recD1, record_id: "recD5", 小事项: "另一条" };
    const { snap } = await world((f) => withDaily(f, [recD1, recD4, recD5], { groups: ["recC1", "recC2"], items: { recC1: ["recD1", "recD5"], recC2: ["recD4"] } }));
    const b = okBatch(plan({
      kind: "daily.move", expectRevision: 0, ref: { recordId: "recD4" }, to: { caseId: "recC1", beforeRecordId: "recD5" },
    }, snap));
    expect(textOf(b, "dailyOrder").items.recC1).toEqual(["recD1", "recD4", "recD5"]);
    const recs = textOf(b, "daily").records as Record<string, unknown>[];
    expect(recs.find((r) => r.record_id === "recD4")?.["大事项"]).toBe("年度税务");
  });
});

