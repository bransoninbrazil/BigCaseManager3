import { describe, expect, it } from "vitest";
import type { ApplyResult, Op } from "../../modules/store/contract";
import { createStoreExcelPort } from "./excel-port-store";
import { createExcelStore, excelResult, excelRow } from "./excel-testing";

const errorText = (e: { code: string }): string => `错:${e.code}`;

function setup(reply: (op: Op) => ApplyResult) {
  const ops: Op[] = [];
  const bag = createExcelStore({
    query: () => excelResult([excelRow({ recordId: "r1" })], { revision: 7 }),
    applyOp: async (op) => {
      ops.push(op);
      return reply(op);
    },
  });
  const port = createStoreExcelPort(bag.store, errorText);
  return { port, ops, specs: bag.specs };
}

const OK: ApplyResult = { ok: true, revision: 8, changed: [] };

const Q = {
  primary: null,
  priority: false,
  who: "all" as const,
  status: "open" as const,
  search: "",
  sort: null,
  filters: {},
};

describe("createStoreExcelPort", () => {
  it("load 传查询到 store 并返回结果", async () => {
    const { port, specs } = setup(() => OK);
    const res = await port.load(Q);
    expect(specs[0]).toEqual({ view: "excel", ...Q });
    expect(res.revision).toBe(7);
    expect(res.rows).toHaveLength(1);
  });

  it("update 发 item.update 带 expectRevision 并支持 undo", async () => {
    const { port, ops } = setup((op) => {
      if (op.kind === "item.update") {
        return {
          ...OK,
          notices: [{ code: "follow_case" }],
          previous: {
            primary: "工作",
            secondary: "甲公司",
            caseId: "c1",
            due: null,
            item: {
              recordId: "r1",
              kind: "未完事项",
              short: "",
              work: "旧",
              caseId: "c1",
              primary: "工作",
              secondary: "甲公司",
              owners: [],
              helpers: [],
              due: null,
              target: null,
              rhythm: null,
              status: "未开始",
              note: "",
              urgent: false,
            },
          },
        };
      }
      return OK;
    });
    await port.load(Q);
    const r = await port.update("r1", { work: "新" });
    expect(ops[0]).toEqual({
      kind: "item.update",
      ref: { recordId: "r1" },
      patch: { work: "新" },
      expectRevision: 7,
    });
    if (!r.ok) throw new Error();
    expect(r.notices).toEqual(["follow_case"]);
    await r.undo?.();
    expect(ops[1]?.kind).toBe("item.update");
    const patch = (ops[1] as { patch: Record<string, unknown> }).patch;
    expect(patch.work).toBe("旧");
    expect("primary" in patch).toBe(false);
    expect("secondary" in patch).toBe(false);
  });

  it("update 失败返回 message 与 field", async () => {
    const { port } = setup(() => ({
      ok: false,
      error: { code: "invalid_abbr", field: "short" },
    }));
    await port.load(Q);
    const r = await port.update("r1", { short: "x" });
    expect(r).toEqual({ ok: false, message: "错:invalid_abbr", field: "short" });
  });

  it("create 返回 recordId 并支持 undo", async () => {
    const { port, ops } = setup(() => ({ ...OK, created: { recordId: "n1" } }));
    const r = await port.create({ kind: "未完事项", short: "", work: "新", caseId: "c1", primary: "工作", secondary: "甲公司", owners: [], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false });
    if (!r.ok) throw new Error();
    expect(r.recordId).toBe("n1");
    await r.undo?.();
    expect(ops[1]).toMatchObject({ kind: "item.delete", ref: { recordId: "n1" } });
  });

  it("remove 支持 undo 恢复", async () => {
    const { port, ops } = setup((op) =>
      op.kind === "item.delete" ? { ...OK, trashId: "t1" } : OK,
    );
    const r = await port.remove("r1");
    if (!r.ok) throw new Error();
    await r.undo?.();
    expect(ops[1]).toMatchObject({ kind: "trash.restore", trashId: "t1" });
  });

  it("createSecondary 与 createCase 返回 recordId", async () => {
    const { port, ops } = setup((op) =>
      op.kind === "case.create" ? { ...OK, created: { caseId: "c9" } } : OK,
    );
    const s = await port.createSecondary("工作", "丙公司");
    expect(ops[0]).toMatchObject({
      kind: "catalog.secondary.create",
      primary: "工作",
      name: "丙公司",
    });
    if (!s.ok) throw new Error();
    expect(s.recordId).toBe("丙公司");
    const c = await port.createCase("甲公司审计", "工作", "甲公司");
    if (!c.ok) throw new Error();
    expect(c.recordId).toBe("c9");
  });
});
