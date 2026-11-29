// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });
function show(el: ReactElement): HTMLElement {
  host = document.createElement("div"); document.body.appendChild(host);
  root = createRoot(host); act(() => root?.render(el)); return host;
}
const q = (h: ParentNode, sel: string): HTMLElement => { const el = h.querySelector<HTMLElement>(sel); if (!el) throw new Error(sel); return el; };
const options = (h: ParentNode): string[] => Array.from(h.querySelectorAll('[role="option"]')).map((o) => o.textContent ?? "");
const click = (el: Element): void => { act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const focus = (el: HTMLElement): void => { act(() => { el.focus(); }); };
function type(el: HTMLInputElement, v: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => { set?.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
const key = (el: Element, k: string): void => { act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); }); };
import { RoutineForm } from "./RoutineForm";
import type { RoutineFormMode } from "./RoutineForm";
import type { RoutineActVM, RoutineGroupVM, RoutinePort } from "./routine-port";
import { emptyOptions } from "../shared/testing";
const actRow = { rowId: "r1#1", recordId: "r1", actId: "r1#1", title: "发周报", text: "", rule: { kind: "weekly", weekdays: [5] }, ruleText: "每周五", time: "09:00", zone: "Asia/Shanghai", tz: "Asia/Shanghai", startDay: "2026-01-02", nextDay: "2026-01-09", owners: ["负责人甲"], helpers: [], ownerIds: ["p1"], helperIds: [], readOnly: false, primary: "工作", secondary: "", colorKey: "work", revision: 1 } as RoutineActVM;
const group = { recordId: "r1", name: "乙公司周会", note: null, primary: "工作", secondary: "", colorKey: "work", actCount: 1, acts: [actRow], revision: 1 } as RoutineGroupVM;
function fakePort(): RoutinePort & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const ok = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]); return Promise.resolve({ ok: true as const }); };
  return { calls, load: () => { throw new Error("no"); }, subscribe: () => () => {}, createGroup: ok("createGroup"), updateGroup: ok("updateGroup"), deleteGroup: ok("deleteGroup"), reorderGroup: ok("reorderGroup"), createAct: ok("createAct"), updateAct: ok("updateAct"), deleteAct: ok("deleteAct"), reorderAct: ok("reorderAct") };
}
function mount(mode: RoutineFormMode, port: RoutinePort, extra?: Record<string, unknown>): { host: HTMLElement; onClose: ReturnType<typeof vi.fn>; onSaved: ReturnType<typeof vi.fn> } {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const h = show(createElement(RoutineForm, { mode, options: emptyOptions({ primaries: ["工作", "个人"] }), port, writable: true, today: "2026-01-05", defaultPrimary: null, onClose, onSaved, ...extra }));
  return { host: h, onClose, onSaved };
}
const flush = async (): Promise<void> => { await act(async () => { await Promise.resolve(); }); };
describe("RoutineForm", () => {
  it("new 模式标题与加动作", () => {
    const port = fakePort();
    const { host } = mount({ kind: "new" }, port);
    expect(q(host, "h4").textContent).toBe("新建例行");
    expect(host.querySelectorAll(".bcm2-act-fields").length).toBe(1);
    click(q(host, ".bcm2-act-add"));
    expect(host.querySelectorAll(".bcm2-act-fields").length).toBe(2);
    expect(host.querySelectorAll(".bcm2-act-remove").length).toBe(2);
  });
  it("new 直接保存报错", async () => {
    const port = fakePort();
    const { host } = mount({ kind: "new" }, port);
    click(q(host, '[data-role="submit"]'));
    await flush();
    expect(port.calls.length).toBe(0);
    const errs = Array.from(host.querySelectorAll(".bcm2-field-error")).map((e) => e.textContent ?? "").join("|");
    expect(errs).toContain("请填写例行名称");
    expect(errs).toContain("请填写动作内容");
  });
  it("new 填写后保存调用 createGroup", async () => {
    const port = fakePort();
    const { host, onSaved } = mount({ kind: "new" }, port);
    type(q(host, '[data-field="name"] input') as HTMLInputElement, "丙公司月报");
    type(q(host, ".bcm2-act-action") as HTMLInputElement, "出月报");
    click(q(host, '[data-role="submit"]'));
    await flush();
    expect(port.calls[0]?.[0]).toBe("createGroup");
    expect(port.calls[0]?.[1]).toMatchObject({ name: "丙公司月报", primary: "工作" });
    const acts = port.calls[0]?.[2] as unknown[];
    expect(acts.length).toBe(1);
    expect(acts[0]).toMatchObject({ action: "出月报", tz: "巴西", startDay: "2026-01-05" });
    expect(onSaved).toHaveBeenCalledWith({ ok: true }, "丙公司月报");
  });
  it("act 模式编辑动作", async () => {
    const port = fakePort();
    const { host } = mount({ kind: "act", group, act: actRow }, port);
    expect(q(host, "h4").textContent).toBe("编辑动作");
    expect(host.querySelector('[data-field="name"] input')).toBeNull();
    type(q(host, ".bcm2-act-action") as HTMLInputElement, "发月报");
    click(q(host, '[data-role="submit"]'));
    await flush();
    expect(port.calls[0]).toEqual(["updateAct", "r1", "r1#1", { action: "发月报" }]);
  });
  it("act 模式不改直接保存关闭", async () => {
    const port = fakePort();
    const { host, onClose } = mount({ kind: "act", group, act: actRow }, port);
    click(q(host, '[data-role="submit"]'));
    await flush();
    expect(onClose).toHaveBeenCalled();
    expect(port.calls.length).toBe(0);
  });
  it("group 模式取消需确认", () => {
    const port = fakePort();
    const { host, onClose } = mount({ kind: "group", group }, port);
    expect(host.querySelectorAll(".bcm2-act-fields").length).toBe(0);
    type(q(host, '[data-field="name"] input') as HTMLInputElement, "乙公司周会改");
    click(q(host, '[data-role="cancel"]'));
    const confirm = q(host, ".bcm2-confirm");
    click(q(confirm, '[data-role="ok"]'));
    expect(onClose).toHaveBeenCalled();
  });
  it("group 模式保存失败显示错误", async () => {
    const port = fakePort();
    port.updateGroup = vi.fn(() => Promise.resolve({ ok: false as const, message: "写入冲突" }));
    const { host, onSaved } = mount({ kind: "group", group }, port);
    type(q(host, '[data-field="name"] input') as HTMLInputElement, "乙公司周会改");
    click(q(host, '[data-role="submit"]'));
    await flush();
    expect(q(host, '[role="alert"]').textContent).toBe("写入冲突");
    expect(onSaved).not.toHaveBeenCalled();
  });
  it("只读时保存按钮禁用", () => {
    const port = fakePort();
    const { host } = mount({ kind: "new" }, port, { writable: false });
    expect((q(host, '[data-role="submit"]') as HTMLButtonElement).disabled).toBe(true);
  });
});
void options; void focus; void key;
