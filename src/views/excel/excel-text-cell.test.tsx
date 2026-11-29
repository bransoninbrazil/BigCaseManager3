// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, flush, q, show, type } from "../shared/dom-test";
import { ExcelTextCell, type CellNav } from "./ExcelTextCell";
afterEach(cleanup);
interface Log { start: number; exit: number; commits: string[]; navs: CellNav[] }
function Harness(p: { log: Log; value?: string; hint?: string | null; multiline?: boolean; writable?: boolean; editing?: boolean; validate?: (v: string) => string | null }): ReactElement {
  const [editing, setEditing] = useState(p.editing ?? false);
  const cell = createElement(ExcelTextCell, {
    col: "work", value: p.value ?? "收资料", multiline: p.multiline ?? false, hint: p.hint ?? null, editing, writable: p.writable ?? true, error: null,
    ...(p.validate ? { validate: p.validate } : {}),
    onStart: () => { p.log.start += 1; setEditing(true); },
    onExit: () => { p.log.exit += 1; setEditing(false); },
    onCommit: (v: string) => { p.log.commits.push(v); },
    onNav: (d: CellNav) => { p.log.navs.push(d); setEditing(false); },
  });
  return createElement("table", null, createElement("tbody", null, createElement("tr", null, cell)));
}
const newLog = (): Log => ({ start: 0, exit: 0, commits: [], navs: [] });
function press(el: Element, init: KeyboardEventInit): void {
  act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); });
}
const input = (h: HTMLElement): HTMLInputElement => q(h, "input.bcm2-xl-input") as HTMLInputElement;
describe("ExcelTextCell", () => {
  it("双击进入编辑并全选一次", () => {
    const log = newLog();
    const h = show(createElement(Harness, { log }));
    const td = q(h, "td.bcm2-xl-cell");
    act(() => { td.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(log.start).toBe(1);
    const el = input(h);
    expect(el).not.toBeNull();
    expect(document.activeElement).toBe(el);
    expect(el.selectionStart).toBe(0);
    expect(el.selectionEnd).toBe(3);
    type(el, "收资料补");
    expect(el.selectionStart).toBe(4);
  });
  it("组字中不提交", () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true }));
    const el = input(h);
    type(el, "新值");
    press(el, { key: "Enter", isComposing: true });
    press(el, { key: "Tab", isComposing: true });
    press(el, { key: "Escape", isComposing: true });
    expect(log.commits).toEqual([]);
    expect(log.navs).toEqual([]);
    expect(log.exit).toBe(0);
    expect(input(h)).not.toBeNull();
  });
  it("Enter 提交并下移", async () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true }));
    const el = input(h);
    type(el, "新值");
    press(el, { key: "Enter" });
    await flush();
    expect(log.commits).toEqual(["新值"]);
    expect(log.navs).toEqual(["down"]);
  });
  it("Shift+Tab 前移", async () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true }));
    const el = input(h);
    type(el, "新值");
    press(el, { key: "Tab", shiftKey: true });
    await flush();
    expect(log.navs).toEqual(["prev"]);
  });
  it("Tab 后移", async () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true }));
    const el = input(h);
    type(el, "新值");
    press(el, { key: "Tab" });
    await flush();
    expect(log.navs).toEqual(["next"]);
  });
  it("Esc 取消", () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true }));
    const el = input(h);
    type(el, "新值");
    press(el, { key: "Escape" });
    expect(log.commits).toEqual([]);
    expect(log.exit).toBe(1);
    expect(h.querySelector("input.bcm2-xl-input")).toBeNull();
  });
  it("校验失败不提交", async () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true, validate: (v: string) => (v.includes("-") ? "简称不能含「-」" : null) }));
    const el = input(h);
    type(el, "甲-乙");
    press(el, { key: "Enter" });
    await flush();
    expect(log.commits).toEqual([]);
    expect(log.navs).toEqual([]);
    expect(q(h, ".bcm2-xl-cell-error").textContent).toBe("简称不能含「-」");
  });
  it("备注多行 Shift+Enter 换行", async () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, editing: true, multiline: true }));
    const ta = q(h, "textarea.bcm2-xl-input") as HTMLTextAreaElement;
    expect(ta).not.toBeNull();
    type(ta, "第一行");
    press(ta, { key: "Enter", shiftKey: true });
    expect(log.commits).toEqual([]);
    expect(q(h, "textarea.bcm2-xl-input")).not.toBeNull();
    press(ta, { key: "Enter" });
    await flush();
    expect(log.commits).toEqual(["第一行"]);
  });
  it("跟进频率提示", () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, value: "", hint: "每周跟进1次" }));
    expect(q(h, ".bcm2-xl-hint").textContent).toBe("每周跟进1次");
  });
  it("只读不可编辑", () => {
    const log = newLog();
    const h = show(createElement(Harness, { log, writable: false }));
    const td = q(h, "td.bcm2-xl-cell");
    act(() => { td.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(log.start).toBe(0);
    expect(h.querySelector("input.bcm2-xl-input")).toBeNull();
  });
});
