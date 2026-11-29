// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, click, flush, key, q, all, show } from "../shared/dom-test";
import { ServicesContext, type Route, type ViewServices } from "../shared/services";
import { createFakeStoreBag, createRealClock, emptyOptions } from "../shared/testing";
import { createPagePrefs, DEFAULT_ROUTINE_PREFS } from "../shared/page-prefs";
import { RoutineView } from "./RoutineView";
import type { RoutineActVM, RoutineGroupVM, RoutinePort, RoutineVM } from "./routine-port";
afterEach(cleanup);
const a1 = { rowId: "r1#1", recordId: "r1", actId: "r1#1", title: "发周报", text: "", rule: { kind: "daily" }, ruleText: "每天", time: "09:00", zone: "Asia/Shanghai", tz: "Asia/Shanghai", startDay: "2026-01-01", nextDay: "2026-01-06", owners: ["负责人甲", "协助人乙"], helpers: [], ownerIds: [], helperIds: [], readOnly: false, primary: "工作", secondary: "例会", colorKey: "work", revision: 1 } as RoutineActVM;
const a2 = { ...a1, rowId: "r1#2", actId: "r1#2", title: "收周报", time: null, zone: null, tz: "system", nextDay: null, owners: [] } as RoutineActVM;
const g1 = { recordId: "r1", name: "乙公司周会", note: "备注甲", primary: "工作", secondary: "例会", colorKey: "work", actCount: 2, acts: [a1, a2], revision: 1 } as RoutineGroupVM;
const g2 = { ...g1, recordId: "r2", name: "丙公司月报", primary: "个人", actCount: 0, acts: [] } as RoutineGroupVM;
function fakePort(ready = true) {
  const loads: (string | null)[] = [];
  const port = {
    load: (p: string | null): RoutineVM => { loads.push(p); return { groups: ready ? [g1, g2] : [], counts: { visible: 2, groups: 2, acts: 2 }, options: emptyOptions({ primaries: ["工作", "个人"] }), revision: 1, ready }; },
    subscribe: () => () => {},
    createGroup: vi.fn(), updateGroup: vi.fn(), createAct: vi.fn(), updateAct: vi.fn(),
    deleteGroup: vi.fn(() => Promise.resolve({ ok: true as const, undo: () => Promise.resolve({ ok: true as const }) })),
    deleteAct: vi.fn(() => Promise.resolve({ ok: false as const, message: "写入冲突" })),
    reorderGroup: vi.fn(() => Promise.resolve({ ok: true as const })),
    reorderAct: vi.fn(() => Promise.resolve({ ok: true as const })),
  };
  return { port: port as unknown as RoutinePort & typeof port, loads };
}
function mount(port: RoutinePort, route: Route = { view: "routine" }, writable = true): HTMLElement {
  const { store } = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable, sandboxExists: true } });
  const clock = createRealClock({ tz: "America/Sao_Paulo" });
  const layer = document.createElement("div"); document.body.appendChild(layer);
  const services: ViewServices = { store, clock, tz: "America/Sao_Paulo", errorText: (e) => e.code, go: () => {}, layer, route };
  return show(createElement(ServicesContext.Provider, { value: services }, createElement(RoutineView, { port, prefs: createPagePrefs("routine", DEFAULT_ROUTINE_PREFS) })));
}
describe("RoutineView", () => {
  it("渲染 2 组并按一级筛选", async () => {
    const { port, loads } = fakePort();
    mount(port);
    await flush();
    expect(all(document, "section.bcm2-routine-group").length).toBe(2);
    const chip = q(document, '.bcm2-routine-filter .bcm2-chip[data-primary="工作"]');
    expect(chip).toBeTruthy();
    click(chip as HTMLElement);
    await flush();
    expect(loads[loads.length - 1]).toBe("工作");
    expect((chip as HTMLElement).getAttribute("aria-pressed")).toBe("true");
  });
  it("新建打开表单，只读时新建禁用", async () => {
    const { port } = fakePort();
    mount(port);
    await flush();
    click(q(document, ".bcm2-routine-new") as HTMLElement);
    await flush();
    expect(q(document, '.bcm2-routine-editor .bcm2-routine-form[data-mode="new"]')).toBeTruthy();
    cleanup();
    const ro = fakePort();
    mount(ro.port, { view: "routine" }, false);
    await flush();
    expect((q(document, ".bcm2-routine-new") as HTMLButtonElement).disabled).toBe(true);
  });
  it("组拖柄键盘下移调用 reorderGroup", async () => {
    const { port } = fakePort();
    mount(port);
    await flush();
    const handle = q(document, "section.bcm2-routine-group .bcm2-routine-head .bcm2-drag") as HTMLElement;
    key(handle, "ArrowDown");
    await flush();
    expect(port.reorderGroup).toHaveBeenCalledWith("r1", null, "r2");
  });
  it("组删除进回收站并提示", async () => {
    const { port } = fakePort();
    mount(port);
    await flush();
    click(q(document, ".bcm2-routine-head .bcm2-delete") as HTMLElement);
    await flush();
    expect(port.deleteGroup).toHaveBeenCalledWith("r1");
    const toast = document.body.querySelector(".bcm2-toast");
    expect(toast?.textContent ?? "").toContain("已移入回收站");
  });
  it("动作删除失败显示冲突", async () => {
    const { port } = fakePort();
    mount(port);
    await flush();
    click(q(document, 'li.bcm2-routine-act[data-act-id="r1#1"] .bcm2-delete') as HTMLElement);
    await flush();
    const li = q(document, 'li.bcm2-routine-act[data-act-id="r1#1"]') as HTMLElement;
    expect(li.getAttribute("data-state")).toBe("failed");
    expect(li.textContent ?? "").toContain("写入冲突");
  });
  it("focus 定位到动作", async () => {
    const { port } = fakePort();
    mount(port, { view: "routine", focus: "r1#2" });
    await flush();
    const el = q(document, '[data-act-id="r1#2"]') as HTMLElement;
    expect(document.activeElement).toBe(el);
  });
  it("未就绪显示 pending 且新建禁用", async () => {
    const { port } = fakePort(false);
    mount(port);
    await flush();
    expect(q(document, ".bcm2-routine-pending")).toBeTruthy();
    expect(all(document, "section.bcm2-routine-group").length).toBe(0);
    expect((q(document, ".bcm2-routine-new") as HTMLButtonElement).disabled).toBe(true);
  });
});
