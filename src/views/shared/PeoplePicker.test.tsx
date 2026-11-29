// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PeoplePicker } from "./PeoplePicker";
import type { PickerGroup, PickerPerson } from "./PeoplePicker";

const people: PickerPerson[] = [
  { id: "p1", name: "负责人甲", aliases: ["老甲"], bot: false, inactive: false },
  { id: "p2", name: "协助人乙", aliases: [], bot: false, inactive: false },
  { id: "p3", name: "停用丙", aliases: [], bot: false, inactive: true },
  { id: "b1", name: "机器人丁", aliases: [], bot: true, inactive: false },
];
const groups: PickerGroup[] = [{ id: "g1", name: "财务组", memberIds: ["p1", "p2", "x9"] }];

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function show(el: ReactElement): HTMLElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(el));
  return host;
}

const q = (h: ParentNode, sel: string): HTMLElement => {
  const el = h.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(sel);
  return el;
};

const options = (h: ParentNode): string[] =>
  Array.from(h.querySelectorAll('[role="option"]')).map((o) => o.textContent ?? "");

const click = (el: Element): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

const focus = (el: HTMLElement): void => {
  act(() => {
    el.focus();
  });
};

function type(el: HTMLInputElement, v: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const key = (el: Element, k: string): void => {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  });
};

function mount(value: readonly string[], extra?: { disabled?: boolean }) {
  const onChange = vi.fn();
  const h = show(
    createElement(PeoplePicker, {
      field: "owners",
      label: "负责人",
      people,
      groups,
      value,
      onChange,
      ...extra,
    }),
  );
  return { h, onChange };
}

function openPanel(h: HTMLElement): HTMLInputElement {
  const input = q(h, ".bcm2-people-search") as HTMLInputElement;
  focus(input);
  return input;
}

function findOption(h: ParentNode, text: string): Element {
  const el = Array.from(h.querySelectorAll('[role="option"]')).find((o) => o.textContent === text);
  if (!el) throw new Error(text);
  return el;
}

describe("PeoplePicker", () => {
  it("focus 后人员页只列启用的人员", () => {
    const { h } = mount([]);
    openPanel(h);
    expect(options(h)).toEqual(["负责人甲", "协助人乙"]);
  });

  it("按别名搜索与无匹配", () => {
    const { h } = mount([]);
    const input = openPanel(h);
    type(input, "老甲");
    expect(options(h)).toEqual(["负责人甲"]);
    type(input, "无此人");
    expect(h.textContent).toContain("无匹配");
  });

  it("点击人员选项切换选中", () => {
    const { h, onChange } = mount(["p1"]);
    openPanel(h);
    click(findOption(h, "协助人乙"));
    expect(onChange).toHaveBeenCalledWith(["p1", "p2"]);
    click(findOption(h, "负责人甲"));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("分组页选择整组并忽略不存在的成员", () => {
    const { h, onChange } = mount(["p2"]);
    openPanel(h);
    click(q(h, '[data-tab="groups"]'));
    const option = q(h, '[role="option"]');
    expect(option.textContent).toBe("财务组2人");
    click(option);
    expect(onChange).toHaveBeenCalledWith(["p2", "p1"]);
  });

  it("机器人页显示机器人标记", () => {
    const { h } = mount([]);
    openPanel(h);
    click(q(h, '[data-tab="bots"]'));
    const option = q(h, '[role="option"]');
    expect(option.textContent).toBe("机器人丁机器人");
  });

  it("chip 显示已选并支持移除", () => {
    const { h, onChange } = mount(["p1", "zz"]);
    const chips = Array.from(h.querySelectorAll(".bcm2-people-chip")).map(
      (c) => c.firstChild?.textContent,
    );
    expect(chips).toEqual(["负责人甲", "zz"]);
    click(q(h, '[aria-label="移除 负责人甲"]'));
    expect(onChange).toHaveBeenCalledWith(["zz"]);
  });

  it("Escape 关闭面板且不冒泡", () => {
    const outer = vi.fn();
    const onChange = vi.fn();
    const h = show(
      createElement(
        "div",
        { onKeyDown: outer },
        createElement(PeoplePicker, {
          field: "owners",
          label: "负责人",
          people,
          groups,
          value: [],
          onChange,
        }),
      ),
    );
    const input = openPanel(h);
    key(input, "Escape");
    expect(outer).not.toHaveBeenCalled();
    expect(h.querySelector('[role="listbox"]')).toBeNull();
  });

  it("disabled 时不可打开面板", () => {
    const { h } = mount([], { disabled: true });
    const input = q(h, ".bcm2-people-search") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    focus(input);
    expect(h.querySelector('[role="listbox"]')).toBeNull();
  });
});
