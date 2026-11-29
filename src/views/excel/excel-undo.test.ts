import { describe, expect, it } from "vitest";
import type { ApplyResult, Op } from "../../modules/store/contract";
import { createStoreExcelPort } from "./excel-port-store";
import { createExcelStore, excelResult, excelRow } from "./excel-testing";

/** 契约补（04:00）④ 撤销回写规则、⑤ 清空节奏。夹具只用脱敏名。 */
const errorText = (e: { code: string }): string => `错:${e.code}`;
const Q = { primary: null, priority: false, who: "all" as const, status: "open" as const, search: "", sort: null, filters: {} };

function prevItem(caseId: string | null) {
  return {
    recordId: "r1", kind: "未完事项", short: "", work: "旧", caseId, primary: "工作", secondary: "甲公司",
    owners: ["负责人甲"], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false,
  };
}

function setup(first: ApplyResult, later: (op: Op) => ApplyResult = () => ({ ok: true, revision: 9, changed: [] })) {
  const ops: Op[] = [];
  const bag = createExcelStore({
    query: () => excelResult([excelRow({ recordId: "r1" })], { revision: 7 }),
    applyOp: async (op) => {
      ops.push(op);
      return ops.length === 1 ? first : later(op);
    },
  });
  const port = createStoreExcelPort(bag.store, errorText);
  port.load(Q);
  return { port, ops };
}

const okWith = (caseId: string | null): ApplyResult =>
  ({ ok: true, revision: 8, changed: [], previous: { primary: "工作", secondary: "甲公司", caseId, due: null, item: prevItem(caseId) } }) as unknown as ApplyResult;
const patchOf = (op: Op | undefined): Record<string, unknown> => (op as unknown as { patch: Record<string, unknown> }).patch;

describe("Excel 撤销（契约补④）", () => {
  it("大事项不变且已挂：撤销补丁去掉一二级", async () => {
    const { port, ops } = setup(okWith("c1"));
    const w = await port.update("r1", { work: "新" });
    if (!w.ok) throw new Error();
    await w.undo?.();
    expect(patchOf(ops[1])).toMatchObject({ work: "旧", caseId: "c1" });
    expect("primary" in patchOf(ops[1])).toBe(false);
    expect("secondary" in patchOf(ops[1])).toBe(false);
  });
  it("改挂（caseId 变了）：撤销补丁带一二级", async () => {
    const { port, ops } = setup(okWith("c1"));
    const w = await port.update("r1", { caseId: "c2" });
    if (!w.ok) throw new Error();
    await w.undo?.();
    expect(patchOf(ops[1])).toMatchObject({ caseId: "c1", primary: "工作", secondary: "甲公司" });
  });
  it("未挂大事项：撤销补丁带一二级", async () => {
    const { port, ops } = setup(okWith(null));
    const w = await port.update("r1", { primary: "生活" });
    if (!w.ok) throw new Error();
    await w.undo?.();
    expect(patchOf(ops[1])).toMatchObject({ primary: "工作", secondary: "甲公司", caseId: null });
  });
  it("撤销遇 unchanged：视为无需撤销（ok、无提示）", async () => {
    const { port } = setup(okWith("c1"), () => ({ ok: false, error: { code: "unchanged" } }));
    const w = await port.update("r1", { work: "新" });
    if (!w.ok) throw new Error();
    const u = await w.undo?.();
    expect(u).toEqual({ ok: true, notices: [] });
  });
  it("普通写入遇 unchanged 仍按失败返回（只撤销静默）", async () => {
    const { port } = setup({ ok: false, error: { code: "unchanged" } } as ApplyResult);
    const w = await port.update("r1", { work: "旧" });
    expect(w).toEqual({ ok: false, message: "错:unchanged", field: null });
  });
});

describe("Excel 清空跟进节奏（契约补⑤）", () => {
  it("清空发 rhythm:null；due_required 无 field 时以错误码落格", async () => {
    const { port, ops } = setup({ ok: false, error: { code: "due_required" } } as ApplyResult);
    const w = await port.update("r1", { rhythm: null });
    expect(patchOf(ops[0])).toEqual({ rhythm: null });
    expect(w).toEqual({ ok: false, message: "错:due_required", field: "due_required" });
  });
  it("数据层给了 field 时原样用", async () => {
    const { port } = setup({ ok: false, error: { code: "due_required", field: "due" } } as ApplyResult);
    const w = await port.update("r1", { rhythm: null });
    expect(w).toEqual({ ok: false, message: "错:due_required", field: "due" });
  });
});
