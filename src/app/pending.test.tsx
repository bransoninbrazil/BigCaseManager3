// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { createElement, useState, type ReactElement } from "react";
import { AppShell } from "./AppShell";
import { all, cleanup, click, flush, q, show } from "../views/shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions } from "../views/shared/testing";
import { createRegistry } from "./registry";
import type { ApplyResult, Op, PendingWrite, PendingWritesFilter, Store } from "../modules/store/contract";
import { useServices } from "../views/shared/services";
import { useMobilePending } from "../views/shared/pending-marks";
import { DISCARD_CONFIRM, MOBILE_COUNT_TEXT, PLUGIN_COUNT_TEXT } from "./PendingBar";
import { opRecordId, QUEUED_TEXT, withQueuedHook } from "./queued-store";

afterEach(cleanup);

const P1: PendingWrite = { id: "plugin:items/1.json", source: "plugin", type: "update", target: "r9", time: null, summary: "待写入：收资料", table: "items", file: "1.json" };
const P2: PendingWrite = { id: "plugin:items/2.json", source: "plugin", type: "update", target: null, time: null, summary: "待写入：出报告", table: "items", file: "2.json", failed: "io_failed queue/items/2.json" };
const M1: PendingWrite = { id: "mobile:mob_1", source: "mobile", type: "set_status", target: "r1", time: null, summary: "待写入：负责人甲的事" };

function Probe(): ReactElement {
  const { store } = useServices();
  const r1 = useMobilePending("r1");
  const r2 = useMobilePending("r2");
  const [res, setRes] = useState("");
  return createElement("div", { className: "probe" },
    createElement("span", { className: "r1", "data-pending": r1 ? "mobile" : "" }),
    createElement("span", { className: "r2", "data-pending": r2 ? "mobile" : "" }),
    createElement("button", {
      className: "complete-r2",
      onClick: () => void store.apply({ kind: "item.complete", ref: { recordId: "r2" }, expectRevision: 0 } as Op).then((r) => setRes(r.ok && r.queued ? "queued" : "plain")),
    }),
    createElement("span", { className: "res" }, res));
}

function mount(o: { plugin?: PendingWrite[]; mobile?: PendingWrite[]; discard?: ApplyResult["ok"] } = {}) {
  let plugin = o.plugin ?? [];
  let mobile = o.mobile ?? [];
  const discarded: string[] = [];
  const filters: (PendingWritesFilter | undefined)[] = [];
  const bag = createFakeStoreBag({
    source: { kind: "official-ro", root: "", writable: false, sandboxExists: false },
    queryCatalog: () => ({ view: "catalog", rows: [], options: emptyOptions(), revision: 0 }),
  });
  const store: Store = {
    ...bag.store,
    pendingWrites: async (f) => {
      filters.push(f);
      const items = f?.source === "plugin" ? plugin : f?.source === "mobile" ? mobile : [...plugin, ...mobile];
      return { count: items.length, items };
    },
    discardPluginQueue: async (id) => {
      discarded.push(id);
      if (o.discard === false) return { ok: false, error: { code: "io_failed" } };
      plugin = plugin.filter((w) => w.id !== id);
      return { ok: true, value: { moved: "done/discarded-1.json" } };
    },
    // 手机 apply：数据层写进 orders/mobile，之后 pendingWrites 能列出
    apply: async () => {
      mobile = [...mobile, { id: `mobile:mob_${mobile.length + 2}`, source: "mobile", type: "set_status", target: "r2", time: null, summary: "待写入：r2" }];
      return { ok: true, revision: 0, changed: ["orders"], queued: true };
    },
  };
  const reg = createRegistry();
  reg.registerView({ id: "flow", title: "未完事项", slot: "tab", order: 10, render: () => createElement(Probe) });
  const h = show(createElement(AppShell, { store, clock: createFakeClock({ tz: "America/Sao_Paulo" }), registry: reg }));
  return { h, discarded, filters, emit: bag.emit };
}

describe("待写入条（0.0.8 r2）", () => {
  it("都没有：不显示", async () => {
    const m = mount();
    await flush();
    expect(m.h.querySelector(".bcm2-pending")).toBeNull();
  });
  it("计数：本机与手机分开；按 source 分别取", async () => {
    const m = mount({ plugin: [P1, P2], mobile: [M1] });
    await flush();
    const bar = q(m.h, '.bcm2-pending[role="status"]');
    expect(bar.getAttribute("data-plugin")).toBe("2");
    expect(bar.getAttribute("data-mobile")).toBe("1");
    expect(q(bar, '.bcm2-pending-count[data-source="plugin"]').textContent).toBe(PLUGIN_COUNT_TEXT(2));
    expect(q(bar, '.bcm2-pending-count[data-source="mobile"]').textContent).toBe(MOBILE_COUNT_TEXT(1));
    expect(m.filters).toContainEqual({ source: "plugin" });
    expect(m.filters).toContainEqual({ source: "mobile" });
  });
  it("查看列表：只有本机项有「放弃这次修改」；失败项不显示原文路径", async () => {
    const m = mount({ plugin: [P1, P2], mobile: [M1] });
    await flush();
    click(q(m.h, 'button[data-role="pending-toggle"]'));
    const items = all(m.h, "li.bcm2-pending-item");
    expect(items.map((li) => li.getAttribute("data-source"))).toEqual(["plugin", "plugin", "mobile"]);
    expect(items[2]!.querySelector('button[data-role="discard"]')).toBeNull();
    expect(items[0]!.querySelector('button[data-role="discard"]')!.textContent).toBe("放弃这次修改");
    expect(m.h.textContent ?? "").not.toContain("撤销这次修改");
    expect(items[1]!.getAttribute("data-failed")).toBe("true");
    expect(m.h.textContent ?? "").not.toContain("queue/");
  });
  it("「放弃这次修改」二次确认（0.1.0 改名）：取消不动；确认按 id 丢弃并重读", async () => {
    const m = mount({ plugin: [P1], mobile: [] });
    await flush();
    click(q(m.h, 'button[data-role="pending-toggle"]'));
    click(q(m.h, 'button[data-role="discard"]'));
    expect(q(m.h, ".bcm2-confirm-title").textContent).toBe(DISCARD_CONFIRM.title);
    click(q(m.h, '.bcm2-confirm button[data-role="cancel"]'));
    expect(m.discarded).toEqual([]);
    click(q(m.h, 'button[data-role="discard"]'));
    click(q(m.h, '.bcm2-confirm button[data-role="confirm"]'));
    await flush();
    await flush();
    expect(m.discarded).toEqual(["plugin:items/1.json"]);
    expect(m.h.querySelector(".bcm2-pending")).toBeNull();
  });
  it("撤销失败：data-kind=error 说明", async () => {
    const m = mount({ plugin: [P1], discard: false });
    await flush();
    click(q(m.h, 'button[data-role="pending-toggle"]'));
    click(q(m.h, 'button[data-role="discard"]'));
    click(q(m.h, '.bcm2-confirm button[data-role="confirm"]'));
    await flush();
    expect(q(m.h, '.bcm2-pending-error[data-kind="error"]').textContent).not.toBe("");
  });
  it("行上标记：手机待写入的 target 行标 data-pending；apply 返回 queued 立刻标该行并提示一次", async () => {
    const m = mount({ mobile: [M1] });
    await flush();
    expect(q(m.h, ".r1").getAttribute("data-pending")).toBe("mobile");
    expect(q(m.h, ".r2").getAttribute("data-pending")).toBe("");
    click(q(m.h, "button.complete-r2"));
    await flush();
    expect(q(m.h, ".res").textContent).toBe("queued");
    expect(q(m.h, ".r2").getAttribute("data-pending")).toBe("mobile");
    click(q(m.h, "button.complete-r2"));
    await flush();
    const n = Array.from(m.h.querySelectorAll(".bcm2-notice")).filter((x) => x.firstChild?.textContent === QUEUED_TEXT);
    expect(n.length).toBe(1);
  });
});

describe("withQueuedHook", () => {
  it("只在 ok && queued 时回调；其它方法照常转发", async () => {
    const seen: string[] = [];
    let n = 0;
    const base = createFakeStoreBag().store;
    const store: Store = { ...base, apply: async () => (n++ === 0 ? { ok: true, revision: 1, changed: [], queued: true } : { ok: true, revision: 1, changed: [] }), lastBackgroundResult: () => null };
    const s = withQueuedHook(store, (op) => seen.push(opRecordId(op) ?? "-"));
    await s.apply({ kind: "item.complete", ref: { recordId: "r1" }, expectRevision: 0 } as Op);
    await s.apply({ kind: "item.complete", ref: { recordId: "r2" }, expectRevision: 0 } as Op);
    expect(seen).toEqual(["r1"]);
    expect(s.lastBackgroundResult()).toBeNull();
    expect(opRecordId({ kind: "item.create" } as unknown as Op)).toBeNull();
  });
});
