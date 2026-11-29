// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApplyResult, Op, PeoplePageResult, PeopleRow, QueryResult, QuerySpec, Store } from "../../modules/store/contract";
import { cleanup, click, flush, pick, q, show, type } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions, renderWithServices } from "../shared/testing";
import { PeopleView } from "./PeopleView";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** 只用占位名（负责人甲/乙、机器人甲），不含飞书 id / open_id / 电话 / 邮箱。 */
function person(p: Partial<PeopleRow> & { id: string; name: string }): PeopleRow {
  return { aliases: [], displayName: p.name, hasFeishuId: false, bot: false, inactive: false, pending: false, awaitingFeishu: false, groups: [], ...p };
}
const JIA = person({ id: "p1", name: "甲", displayName: "负责人甲", hasFeishuId: true, aliases: ["阿甲"], groups: ["g1"] });
const YI = person({ id: "pending:x1", name: "负责人乙", pending: true, awaitingFeishu: true });
const BOT = person({ id: "b1", name: "机器人甲", bot: true });
const OFF = person({ id: "p3", name: "负责人丙", inactive: true });

function page(p: Partial<PeoplePageResult> = {}): PeoplePageResult {
  return {
    view: "people", missing: false, rows: [JIA, YI, BOT, OFF],
    groups: [{ id: "g1", name: "审计组", memberIds: ["p1"], active: true }],
    unrecognized: [{ name: "旧写法丁", count: 2 }],
    counts: { people: 4, groups: 1, awaiting: 1 }, options: emptyOptions(), revision: 5, ...p,
  };
}

function mount(o: { writable?: boolean; result?: PeoplePageResult; reply?: (op: Op) => ApplyResult } = {}) {
  const ops: Op[] = [];
  const queries: string[] = [];
  const bag = createFakeStoreBag({
    source: { kind: o.writable === false ? "official-ro" : "sandbox", root: "", writable: o.writable !== false, sandboxExists: true },
    applyOp: async (op) => { ops.push(op); return o.reply ? o.reply(op) : { ok: true, revision: 6, changed: [] }; },
  });
  const query = ((s: QuerySpec): QueryResult => {
    queries.push(s.view);
    return s.view === "people" ? (o.result ?? page()) : bag.store.query(s);
  }) as Store["query"];
  const store: Store = { ...bag.store, query };
  const h = show(renderWithServices(store, createFakeClock(), createElement(PeopleView, {})));
  return { h, ops, queries, emit: bag.emit };
}

const row = (h: HTMLElement, id: string): HTMLElement => q(h, `li.bcm2-people-row[data-id="${id}"]`) as HTMLElement;

async function opened(m: ReturnType<typeof mount>): Promise<void> {
  await flush();
  await flush();
  void m;
}

describe("人员页确认框挂 layer（单 24/25）", () => {
  it("停用确认框挂到 .bcm2-layer，竖向贴在触发行下方（--bcm2-anchor-y）", async () => {
    const m = mount();
    await opened(m);
    const li = row(m.h, "p1");
    const layer = q(document.body, ".bcm2-layer");
    vi.spyOn(li, "getBoundingClientRect").mockReturnValue({ top: 560, bottom: 600, left: 0, right: 390, width: 390, height: 40, x: 0, y: 560, toJSON: () => ({}) } as DOMRect);
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({ top: 100, bottom: 100, left: 0, right: 0, width: 0, height: 0, x: 0, y: 100, toJSON: () => ({}) } as DOMRect);
    const sel = q(li, "select.bcm2-people-status") as HTMLSelectElement;
    pick(sel, "inactive");
    await flush();
    const box = q(document.body, ".bcm2-layer > .bcm2-confirm");
    expect(box.getAttribute("data-kind")).toBe("deactivate");
    expect(box.style.getPropertyValue("--bcm2-anchor-y")).toBe("504px");
    expect(m.h.querySelector(".bcm2-people-page > .bcm2-confirm")).toBeNull();
    click(q(box, 'button[data-role="cancel"]'));
    expect(document.body.querySelector(".bcm2-confirm")).toBeNull();
  });
  it("删除分组确认框贴在该分组下方", async () => {
    const m = mount();
    await opened(m);
    const g = q(m.h, 'li.bcm2-people-group[data-id="g1"]');
    vi.spyOn(g, "getBoundingClientRect").mockReturnValue({ top: 300, bottom: 340, left: 0, right: 390, width: 390, height: 40, x: 0, y: 300, toJSON: () => ({}) } as DOMRect);
    click(q(g, 'button[data-role="delete-group"], button[data-role="delete"]'));
    await flush();
    expect(q(document.body, '.bcm2-layer > .bcm2-confirm[data-kind="delete-group"]').style.getPropertyValue("--bcm2-anchor-y")).toBe("344px");
  });
});

describe("人员行失败重试（单 26/27）", () => {
  it("写入失败 → span.bcm2-failed 内「重试」；点了原样再发，成功后失败标记消失", async () => {
    let fail = true;
    const m = mount({ reply: (op) => (op.kind === "people.update" && fail ? ({ ok: false, error: { code: "io_failed" } }) as ApplyResult : { ok: true, revision: 6, changed: [] }) });
    await opened(m);
    click(q(row(m.h, "p1"), 'button[data-role="edit"]'));
    type(q(row(m.h, "p1"), "input.bcm2-people-aliases-input") as HTMLInputElement, "阿甲、甲哥");
    click(q(row(m.h, "p1"), 'button[data-role="save"]'));
    await flush();
    const li = row(m.h, "p1");
    expect(li.getAttribute("data-state")).toBe("failed");
    const retry = q(li, "span.bcm2-failed > button.bcm2-retry");
    expect(retry.textContent).toBe("重试");
    const sent = m.ops.filter((o) => o.kind === "people.update");
    expect(sent.length).toBe(1);
    fail = false;
    click(retry);
    await flush();
    const again = m.ops.filter((o) => o.kind === "people.update");
    expect(again.length).toBe(2);
    expect(again[1]).toEqual(again[0]);
    expect(row(m.h, "p1").getAttribute("data-state")).toBeNull();
    expect(row(m.h, "p1").querySelector("button.bcm2-retry")).toBeNull();
  });
});
