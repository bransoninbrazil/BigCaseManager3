// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import type { TrashResult, TrashRow } from "../../modules/store/contract";
import { all, cleanup, click, flush, q, show } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions, renderWithServices } from "../shared/testing";
import { TrashView } from "./TrashView";
afterEach(cleanup);
const at = (h: number): string => `2026-01-05T${String(h).padStart(2, "0")}:00:00+08:00`;
const rows: TrashRow[] = [
  { trashId: "t1", kind: "item", title: "甲公司申报", deletedAt: at(9) },
  { trashId: "t2", kind: "routine", title: "乙公司周会", deletedAt: at(10) },
  { trashId: "t3", kind: "routine-act", title: "发周报", deletedAt: at(11) },
  { trashId: "t4", kind: "daily-group", title: "甲公司年审", deletedAt: at(12), children: [{ recordId: "d1", title: "收资料" }, { recordId: "d2", title: "出报告" }] },
  { trashId: "t5", kind: "daily", title: "催回函", deletedAt: at(8) },
];
const result = { view: "trash", rows, counts: { all: 5, visible: 5, byKind: {} }, options: emptyOptions(), revision: 1 } as unknown as TrashResult;
function mount(): HTMLElement {
  const { store } = createFakeStoreBag({ queryTrash: () => result });
  return show(renderWithServices(store, createFakeClock(), createElement(TrashView)));
}
function ids(root: HTMLElement): string[] {
  return all(root, ".bcm2-trash-row[data-id]")
    .map((el) => el.getAttribute("data-id") ?? "")
    .sort();
}
describe("回收站 0.0.5", () => {
  it("标签按来源显示", async () => {
    const h = mount();
    await flush();
    const expected: Array<[string, string, string]> = [
      ["t1", "未完事项", "item"],
      ["t2", "例行", "routine"],
      ["t3", "例行动作", "routine"],
      ["t4", "日常（整组）", "daily"],
      ["t5", "日常", "daily"],
    ];
    for (const [id, text, source] of expected) {
      const row = q(h, `.bcm2-trash-row[data-id="${id}"]`);
      const tag = q(row, ".bcm2-tag");
      expect(tag.textContent).toBe(text);
      expect(tag.getAttribute("data-source")).toBe(source);
    }
  });
  it("来源筛选", async () => {
    const h = mount();
    await flush();
    const routine = q(h, '.bcm2-trash-filter .bcm2-chip[data-source="routine"]');
    click(routine);
    await flush();
    expect(ids(h)).toEqual(["t2", "t3"]);
    expect(routine.getAttribute("aria-pressed")).toBe("true");
    click(q(h, '.bcm2-trash-filter .bcm2-chip[data-source="daily"]'));
    await flush();
    expect(ids(h)).toEqual(["t4", "t5"]);
    click(q(h, '.bcm2-trash-filter .bcm2-chip[data-source="item"]'));
    await flush();
    expect(ids(h)).toEqual(["t1"]);
    click(q(h, '.bcm2-trash-filter .bcm2-chip[data-source="all"]'));
    await flush();
    expect(ids(h)).toHaveLength(5);
  });
  it("日常整组展开", async () => {
    const h = mount();
    await flush();
    const expands = all(h, ".bcm2-trash-expand");
    expect(expands).toHaveLength(1);
    const expand = expands[0];
    if (!expand) throw new Error("missing expand");
    expect(expand.textContent).toBe("2 条");
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(all(h, "li.bcm2-trash-child")).toHaveLength(0);
    click(expand);
    await flush();
    expect(expand.getAttribute("aria-expanded")).toBe("true");
    expect(all(h, "li.bcm2-trash-child").map((el) => el.textContent)).toEqual(["收资料", "出报告"]);
    click(expand);
    await flush();
    expect(expand.getAttribute("aria-expanded")).toBe("false");
  });
});
