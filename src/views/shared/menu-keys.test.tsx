// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, click, q, show } from "./dom-test";
import { MoveMenu } from "./MoveMenu";
import { nextIndex } from "./menu-keys";
import { RowMenu } from "../flow/blocks/RowMenu";

afterEach(cleanup);
const key = (k: string, init: KeyboardEventInit = {}): void => {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
  });
};
const focused = (): string | null => (document.activeElement as HTMLElement | null)?.getAttribute("data-role") ?? null;

describe("nextIndex", () => {
  it("↓↑ 循环，Home/End 到两端，其它键 null，空菜单 null", () => {
    expect(nextIndex(3, -1, "ArrowDown")).toBe(0);
    expect(nextIndex(3, 2, "ArrowDown")).toBe(0);
    expect(nextIndex(3, 0, "ArrowUp")).toBe(2);
    expect(nextIndex(3, -1, "ArrowUp")).toBe(2);
    expect(nextIndex(3, 1, "Home")).toBe(0);
    expect(nextIndex(3, 1, "End")).toBe(2);
    expect(nextIndex(3, 1, "Enter")).toBeNull();
    expect(nextIndex(0, -1, "ArrowDown")).toBeNull();
  });
});

describe("上移/下移菜单键盘（无障碍 3）", () => {
  function mount(o: { canUp?: boolean; writable?: boolean } = {}) {
    const onMove = vi.fn();
    const h = show(createElement(MoveMenu, { label: "甲公司", writable: o.writable ?? true, canUp: o.canUp ?? true, canDown: true, onMove }));
    const trigger = q(h, 'button[data-role="more"]');
    act(() => trigger.focus());
    click(trigger);
    return { h, onMove, trigger };
  }
  it("打开即聚焦第一项；↓ 到下移，↓ 循环回上移；Enter（按钮点击）执行并关闭，焦点回到「⋯」", () => {
    const m = mount();
    expect(focused()).toBe("move-up");
    key("ArrowDown");
    expect(focused()).toBe("move-down");
    key("ArrowDown");
    expect(focused()).toBe("move-up");
    key("End");
    click(document.activeElement as HTMLElement);
    expect(m.onMove).toHaveBeenCalledWith(1);
    expect(m.h.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(m.trigger);
  });
  it("置灰项跳过：不能上移时打开先到下移", () => {
    mount({ canUp: false });
    expect(focused()).toBe("move-down");
    key("ArrowUp");
    expect(focused()).toBe("move-down");
  });
  it("Esc 关闭并把焦点还给「⋯」；Tab 也关闭", () => {
    const m = mount();
    key("Escape");
    expect(m.h.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(m.trigger);
    click(m.trigger);
    expect(m.h.querySelector('[role="menu"]')).not.toBeNull();
    key("Tab");
    expect(m.h.querySelector('[role="menu"]')).toBeNull();
  });
});

describe("行菜单键盘", () => {
  it("挂载即聚焦第一可用项，↓ 依次走，Esc 调 onClose", () => {
    const onClose = vi.fn();
    const noop = (): void => {};
    const h = show(createElement(RowMenu, { urgent: false, writable: true, onUrgent: noop, onDefer: noop, onArchive: noop, onComplete: noop, onCancel: noop, onClose }));
    const items = Array.from(h.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'));
    expect(items.length).toBeGreaterThan(1);
    expect(document.activeElement).toBe(items[0]);
    key("ArrowDown");
    expect(document.activeElement).toBe(items[1]);
    key("ArrowUp");
    key("ArrowUp");
    expect(document.activeElement).toBe(items[items.length - 1]);
    key("Escape");
    expect(onClose).toHaveBeenCalled();
  });
});
