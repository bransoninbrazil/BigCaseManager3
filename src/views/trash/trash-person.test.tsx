// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import type { Op, TrashResult, TrashRow } from "../../modules/store/contract";
import { all, cleanup, click, flush, q, show } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions, renderWithServices } from "../shared/testing";
import { TrashView } from "./TrashView";
afterEach(cleanup);
const rows: TrashRow[] = [
  { trashId: "t1", kind: "item", title: "甲公司申报", deletedAt: "2026-01-05T09:00:00+08:00" },
  { trashId: "t6", kind: "person", title: "负责人乙", deletedAt: "2026-01-05T10:00:00+08:00" },
];
const result = { view: "trash", rows, counts: { all: 2, visible: 2, byKind: {} }, options: emptyOptions(), revision: 1 } as unknown as TrashResult;
describe("回收站 0.0.7 人员", () => {
  it("person 标「人员」、来源筛选「人员」、可恢复", async () => {
    const ops: Op[] = [];
    const { store } = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryTrash: () => result,
      applyOp: async (op) => { ops.push(op); return { ok: true, revision: 2, changed: [] }; },
    });
    const h = show(renderWithServices(store, createFakeClock(), createElement(TrashView)));
    await flush();
    const tag = q(q(h, '.bcm2-trash-row[data-id="t6"]'), ".bcm2-tag");
    expect(tag.textContent).toBe("人员");
    expect(tag.getAttribute("data-source")).toBe("people");
    // 「全部」含 person（A 补 04:40：counts.all 含 person，与其它 kind 同口径）
    expect(all(h, ".bcm2-trash-row[data-id]").map((e) => e.getAttribute("data-id")).sort()).toEqual(["t1", "t6"]);
    click(q(h, '.bcm2-trash-filter .bcm2-chip[data-source="item"]'));
    await flush();
    expect(all(h, ".bcm2-trash-row[data-id]").map((e) => e.getAttribute("data-id"))).toEqual(["t1"]);
    click(q(h, '.bcm2-trash-filter .bcm2-chip[data-source="people"]'));
    await flush();
    expect(all(h, ".bcm2-trash-row[data-id]").map((e) => e.getAttribute("data-id"))).toEqual(["t6"]);
    click(q(q(h, '.bcm2-trash-row[data-id="t6"]'), 'button[data-role="restore"]'));
    await flush();
    expect(ops[0]).toMatchObject({ kind: "trash.restore", trashId: "t6" });
  });
});
