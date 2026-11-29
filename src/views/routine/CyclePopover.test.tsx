// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CyclePopover } from "./CyclePopover";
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

describe("CyclePopover", () => {
  it("shows weekly label and opens with every preset checked", () => {
    const onChange = vi.fn();
    const h = show(createElement(CyclePopover, { rule: { kind: "weekly", weekdays: [1, 3] }, onChange }));
    const btn = q(h, ".bcm2-cycle-btn");
    expect(btn.textContent).toBe("每周一、三");
    expect(h.querySelector('[role="dialog"]')).toBeNull();
    click(btn);
    expect(h.querySelector('[role="dialog"]')).not.toBeNull();
    expect(q(h, '[data-preset="every"]').getAttribute("aria-checked")).toBe("true");
  });

  it("selects lastDayOfMonth and confirms", () => {
    const onChange = vi.fn();
    const h = show(createElement(CyclePopover, { rule: { kind: "daily" }, onChange }));
    click(q(h, ".bcm2-cycle-btn"));
    click(q(h, '[data-preset="lastDay"]'));
    click(q(h, ".bcm2-cycle-ok"));
    expect(onChange).toHaveBeenCalledWith({ kind: "lastDayOfMonth" });
    expect(h.querySelector('[role="dialog"]')).toBeNull();
  });

  it("builds weekly rule from every preset", () => {
    const onChange = vi.fn();
    const h = show(createElement(CyclePopover, { rule: { kind: "daily" }, onChange }));
    click(q(h, ".bcm2-cycle-btn"));
    click(q(h, '[data-preset="every"]'));
    type(q(h, ".bcm2-cycle-n") as HTMLInputElement, "1");
    const sel = q(h, ".bcm2-cycle-unit") as HTMLSelectElement;
    act(() => { sel.value = "week"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    click(q(h, '[data-wd="5"]'));
    click(q(h, '[data-wd="2"]'));
    click(q(h, ".bcm2-cycle-ok"));
    expect(onChange).toHaveBeenCalledWith({ kind: "weekly", weekdays: [2, 5] });
  });

  it("rejects zero interval", () => {
    const onChange = vi.fn();
    const h = show(createElement(CyclePopover, { rule: { kind: "daily" }, onChange }));
    click(q(h, ".bcm2-cycle-btn"));
    click(q(h, '[data-preset="every"]'));
    type(q(h, ".bcm2-cycle-n") as HTMLInputElement, "0");
    expect(q(h, '[role="alert"]').textContent).toBe("间隔须为 1–999 的整数");
    expect((q(h, ".bcm2-cycle-ok") as HTMLButtonElement).disabled).toBe(true);
  });

  it("builds nthWorkday rule", () => {
    const onChange = vi.fn();
    const h = show(createElement(CyclePopover, { rule: { kind: "daily" }, onChange }));
    click(q(h, ".bcm2-cycle-btn"));
    click(q(h, '[data-preset="nthWorkday"]'));
    type(q(h, ".bcm2-cycle-n") as HTMLInputElement, "3");
    click(q(h, ".bcm2-cycle-ok"));
    expect(onChange).toHaveBeenCalledWith({ kind: "nthWorkday", n: 3 });
  });

  it("closes on Escape without bubbling or change", () => {
    const onChange = vi.fn();
    const outer = vi.fn();
    const h = show(createElement("div", { onKeyDown: outer }, createElement(CyclePopover, { rule: { kind: "daily" }, onChange })));
    click(q(h, ".bcm2-cycle-btn"));
    const dialog = q(h, '[role="dialog"]');
    key(dialog, "Escape");
    expect(outer).not.toHaveBeenCalled();
    expect(h.querySelector('[role="dialog"]')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows readOnly text and disables trigger", () => {
    const onChange = vi.fn();
    const h = show(createElement(CyclePopover, { rule: { kind: "daily" }, readOnly: true, readOnlyText: "每月第二个周三（旧）", onChange }));
    const btn = q(h, ".bcm2-cycle-btn") as HTMLButtonElement;
    expect(btn.textContent).toBe("每月第二个周三（旧）");
    expect(btn.disabled).toBe(true);
  });
});
