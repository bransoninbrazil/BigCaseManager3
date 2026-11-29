// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { all, cleanup, click, flush, key, q, show } from "../shared/dom-test";
import { ServicesContext, type Route, type ViewServices } from "../shared/services";
import { createFakeStoreBag, createRealClock, emptyOptions } from "../shared/testing";
import { createPagePrefs, DEFAULT_DAILY_PREFS } from "../shared/page-prefs";
import type { CaseRow } from "../../modules/store/contract";
import { DailyView } from "./DailyView";
import type { DailyGroupVM, DailyPort, DailyRowVM, DailyStatusFilter, DailyVM } from "./daily-port";
afterEach(cleanup);
const c1 = { caseId: "c1", name: "甲公司年审", primary: "工作", secondary: "审计", colorKey: "work", revision: 1 } as unknown as CaseRow;
const c2 = { caseId: "c2", name: "乙公司申报", primary: "个人", secondary: "", colorKey: "personal", revision: 1 } as unknown as CaseRow;
const d1 = { recordId: "d1", name: "收资料", itemNumber: null, caseTitle: "甲公司年审", caseId: "c1", itemId: null, primary: "工作", secondary: "审计", colorKey: "work", owners: ["负责人甲"], helpers: [], ownerIds: ["p1"], helperIds: [], due: "2026-01-09", feedbackAt: null, progress: null, percent: 20, status: "正常开展中", statusRaw: "正常开展中", revision: 1 } as DailyRowVM;
const d2 = { ...d1, recordId: "d2", name: "出报告" } as DailyRowVM;
const d3 = { ...d1, recordId: "d3", name: "催回函", caseId: "c2" } as DailyRowVM;
const g1 = { key: "c1", caseId: "c1", caseName: "甲公司年审", case: c1, colorKey: "work", rows: [d1, d2], primary: "工作", secondary: "审计" } as DailyGroupVM;
const g2 = { key: "c2", caseId: "c2", caseName: "乙公司申报", case: c2, colorKey: "personal", rows: [d3], primary: "个人", secondary: "" } as DailyGroupVM;
const gu = { key: "", caseId: null, caseName: "未挂大事项", case: null, colorKey: "", rows: [], primary: "", secondary: "" } as DailyGroupVM;
function fakePort(ready = true) {
  const loads: [string | null, DailyStatusFilter][] = [];
  const ok = () => Promise.resolve({ ok: true as const });
  const port = {
    load: (p: string | null, s: DailyStatusFilter): DailyVM => { loads.push([p, s]); return { groups: ready ? [g1, g2, gu] : [], counts: { visible: 3, groups: 3, open: 3, done: 1 }, options: emptyOptions({ primaries: ["工作", "个人"], cases: [c1, c2] }), revision: 1, ready }; },
    subscribe: () => () => {},
    create: vi.fn(ok), update: vi.fn(ok), remove: vi.fn(ok), reorder: vi.fn(ok), move: vi.fn(ok), reorderGroup: vi.fn(ok), removeGroup: vi.fn(ok),
  };
  return { port: port as unknown as DailyPort & typeof port, loads };
}
function mount(port: DailyPort, route: Route = { view: "daily" }, writable = true): HTMLElement {
  const { store } = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable, sandboxExists: true } });
  const clock = createRealClock({ tz: "America/Sao_Paulo" });
  const layer = document.createElement("div"); document.body.appendChild(layer);
  const services: ViewServices = { store, clock, tz: "America/Sao_Paulo", errorText: (e) => e.code, go: () => {}, layer, route };
  return show(createElement(ServicesContext.Provider, { value: services }, createElement(DailyView, { port, prefs: createPagePrefs("daily", DEFAULT_DAILY_PREFS) })));
}
describe("DailyView", () => {
  it("渲染 3 组，最后一组 data-case-id 为空；点 done 页签切换筛选", async () => {
    const { port, loads } = fakePort();
    const root = mount(port);
    await flush();
    const groups = all(root, "section.bcm2-daily-group");
    expect(groups.length).toBe(3);
    expect(groups[2]?.getAttribute("data-case-id")).toBe("");
    const doneTab = q(root, '.bcm2-daily-status-tabs [data-status="done"]');
    click(doneTab);
    await flush();
    expect(loads[loads.length - 1]).toEqual([null, "done"]);
    expect(doneTab.getAttribute("aria-selected")).toBe("true");
  });
  it("点一级筛选工作 → loads 最后一项为 [工作, open]", async () => {
    const { port, loads } = fakePort();
    const root = mount(port);
    await flush();
    click(q(root, '.bcm2-daily-filter [data-primary="工作"]'));
    await flush();
    expect(loads[loads.length - 1]).toEqual(["工作", "open"]);
  });
  it("组头拖柄 ArrowDown 触发 reorderGroup", async () => {
    const { port } = fakePort();
    const root = mount(port);
    await flush();
    const firstGroup = all(root, "section.bcm2-daily-group")[0];
    expect(firstGroup).toBeTruthy();
    key(q(firstGroup as HTMLElement, ".bcm2-daily-head .bcm2-drag"), "ArrowDown");
    await flush();
    expect(port.reorderGroup).toHaveBeenCalledWith("c1", null, "c2");
  });
  it("行拖柄 ArrowDown 触发 reorder", async () => {
    const { port } = fakePort();
    const root = mount(port);
    await flush();
    const firstGroup = all(root, "section.bcm2-daily-group")[0];
    expect(firstGroup).toBeTruthy();
    key(q(firstGroup as HTMLElement, "li.bcm2-daily-row .bcm2-drag"), "ArrowDown");
    await flush();
    expect(port.reorder).toHaveBeenCalledWith("d1", null, "d2");
  });
  it("组头删除先确认，确认后 removeGroup 并提示", async () => {
    const { port } = fakePort();
    const root = mount(port);
    await flush();
    const firstGroup = all(root, "section.bcm2-daily-group")[0];
    expect(firstGroup).toBeTruthy();
    click(q(firstGroup as HTMLElement, ".bcm2-daily-head .bcm2-delete"));
    await flush();
    const confirm = q(document.body, ".bcm2-confirm");
    expect(confirm.textContent).toContain("不删大事项");
    expect(port.removeGroup).not.toHaveBeenCalled();
    click(q(confirm, '[data-role="ok"]'));
    await flush();
    expect(port.removeGroup).toHaveBeenCalledWith("c1");
    expect(q(document.body, ".bcm2-toast").textContent).toContain("已删除 甲公司年审 下的日常");
  });
  it("组头编辑打开大事项表单；第二组新建打开日常表单", async () => {
    const { port } = fakePort();
    const root = mount(port);
    await flush();
    const groups = all(root, "section.bcm2-daily-group");
    const firstGroup = groups[0];
    const secondGroup = groups[1];
    expect(firstGroup).toBeTruthy();
    expect(secondGroup).toBeTruthy();
    click(q(firstGroup as HTMLElement, ".bcm2-daily-head .bcm2-edit"));
    await flush();
    expect(q(document.body, '.bcm2-daily-editor .bcm2-form[data-kind="case"]')).toBeTruthy();
    click(q(secondGroup as HTMLElement, ".bcm2-daily-add"));
    await flush();
    expect(q(document.body, '.bcm2-daily-form[data-mode="new"]')).toBeTruthy();
  });
  it("route focus 聚焦对应行", async () => {
    const { port } = fakePort();
    mount(port, { view: "daily", focus: "d3" });
    await flush();
    expect(document.activeElement).toBe(q(document.body, 'li.bcm2-daily-row[data-record-id="d3"]'));
  });
  it("ready=false 显示 pending 且新建禁用；只读时新建禁用", async () => {
    const { port } = fakePort(false);
    const root = mount(port);
    await flush();
    expect(q(root, ".bcm2-daily-pending")).toBeTruthy();
    expect((q(root, ".bcm2-daily-new") as HTMLButtonElement).disabled).toBe(true);
    const { port: port2 } = fakePort();
    const root2 = mount(port2, { view: "daily" }, false);
    await flush();
    expect((q(root2, ".bcm2-daily-new") as HTMLButtonElement).disabled).toBe(true);
  });
});
