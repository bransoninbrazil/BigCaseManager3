// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import type { FlowResult, Op, PeoplePageResult, QueryResult, QuerySpec, Store } from "../../modules/store/contract";
import { all, cleanup, click, flush, q, show } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions, flowGroup, itemRow, renderWithServices } from "../shared/testing";
import { FlowView } from "./FlowView";

afterEach(cleanup);

/** 占位名：负责人甲（已识别）、旧写法丁（未识别，原样保留）。 */
const ROW = itemRow({ recordId: "r1", work: "收资料", owners: ["负责人甲", "旧写法丁"] });
function flow(): FlowResult {
  return {
    view: "flow", rows: [ROW],
    groups: [flowGroup({ primary: "工作", secondary: "甲公司", colorKey: "", case: null, rows: [ROW] })],
    counts: { visible: 1, status: { open: 1, done: 0, all: 1 }, who: { mine: 0, others: 1, all: 1 }, botsHidden: 0 },
    options: emptyOptions(), revision: 3,
  };
}
const PEOPLE = { view: "people", missing: false, rows: [], groups: [], unrecognized: [{ name: "旧写法丁", count: 1 }], counts: { people: 0, groups: 0, awaiting: 0 }, options: emptyOptions(), revision: 3 } as PeoplePageResult;

function mount(writable = true) {
  const ops: Op[] = [];
  const bag = createFakeStoreBag({
    source: { kind: writable ? "sandbox" : "official-ro", root: "", writable, sandboxExists: true },
    queryFlow: () => flow(),
    applyOp: async (op) => { ops.push(op); return { ok: true, revision: 4, changed: [] }; },
  });
  const query = ((s: QuerySpec): QueryResult => (s.view === "people" ? PEOPLE : bag.store.query(s))) as Store["query"];
  const store: Store = { ...bag.store, query };
  const h = show(renderWithServices(store, createFakeClock(), createElement(FlowView)));
  return { h, ops };
}

describe("未识别负责人（0.0.7）", () => {
  it("行内标「未识别」，已识别的不标；点「移除」只去掉该名", async () => {
    const { h, ops } = mount();
    const row = q(h, '.bcm2-row[data-record-id="r1"]');
    const avas = all(row, ".bcm2-row-owners > .bcm2-ava");
    expect(avas.map((a) => a.getAttribute("data-unknown"))).toEqual([null, "true"]);
    const unknown = avas[1] as HTMLElement;
    expect(q(unknown, ".bcm2-unknown-tag").textContent).toBe("未识别");
    const btn = q(unknown, 'button.bcm2-unknown-remove[data-role="remove-owner"]');
    expect(btn.getAttribute("aria-label")).toBe("移除 旧写法丁");
    expect(ops.length).toBe(0);
    click(btn);
    await flush();
    expect(ops[0]).toEqual({ kind: "item.update", ref: { recordId: "r1" }, patch: { owners: ["负责人甲"] }, expectRevision: 3 });
  });
  it("只读：「移除」置灰", () => {
    const { h } = mount(false);
    expect((q(h, "button.bcm2-unknown-remove") as HTMLButtonElement).disabled).toBe(true);
  });
});
