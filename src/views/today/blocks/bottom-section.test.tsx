// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach } from "vitest";
import { createElement, act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BottomSection } from "./BottomSection";

const mounted: Array<{ root: Root; host: HTMLElement }> = [];
afterEach(() => {
  for (const { root, host } of mounted.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
});
function mount(el: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(el));
  mounted.push({ root, host });
  return host;
}
function Harness({ initial }: { initial: boolean }): ReactElement {
  const [collapsed, setCollapsed] = useState(initial);
  return createElement(
    BottomSection,
    { title: "例行·日常", count: 2, collapsed, onToggle: () => setCollapsed((v) => !v) },
    createElement("p", { className: "probe" }, "甲公司例会"),
  );
}

function getSection(host: HTMLElement): HTMLElement {
  const el = host.querySelector<HTMLElement>("section.bcm2-today-bottom");
  if (!el) throw new Error("section not found");
  return el;
}
function getButton(host: HTMLElement): HTMLButtonElement {
  const el = host.querySelector<HTMLButtonElement>("button.bcm2-today-bottom-toggle");
  if (!el) throw new Error("button not found");
  return el;
}
function getBody(host: HTMLElement): HTMLElement {
  const el = host.querySelector<HTMLElement>("div.bcm2-today-bottom-body");
  if (!el) throw new Error("body not found");
  return el;
}

describe("BottomSection", () => {
  it("展开态", () => {
    const host = mount(createElement(Harness, { initial: false }));
    const section = getSection(host);
    const btn = getButton(host);
    const body = getBody(host);
    expect(section.getAttribute("data-collapsed")).toBe("false");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const title = host.querySelector<HTMLElement>("span.bcm2-today-bottom-title");
    expect(title?.textContent).toBe("例行·日常");
    const count = btn.querySelector<HTMLElement>("span.bcm2-count");
    expect(count?.textContent).toBe("2");
    expect(body.hidden).toBe(false);
    const probe = host.querySelector<HTMLElement>(".probe");
    expect(probe?.textContent).toBe("甲公司例会");
  });

  it("aria 关联", () => {
    const host = mount(createElement(Harness, { initial: false }));
    const btn = getButton(host);
    const body = getBody(host);
    const controls = btn.getAttribute("aria-controls");
    const labelledby = body.getAttribute("aria-labelledby");
    expect(controls).toBe(body.id);
    expect(labelledby).toBe(btn.id);
    expect(controls).not.toBe("");
    expect(labelledby).not.toBe("");
  });

  it("点击收起", () => {
    const host = mount(createElement(Harness, { initial: false }));
    const btn = getButton(host);
    act(() => btn.click());
    expect(getSection(host).getAttribute("data-collapsed")).toBe("true");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(getBody(host).hidden).toBe(true);
    expect(host.querySelector(".probe")).not.toBeNull();
    act(() => btn.click());
    expect(btn.getAttribute("aria-expanded")).toBe("true");
  });

  it("初始收起", () => {
    const host = mount(createElement(Harness, { initial: true }));
    const btn = getButton(host);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(getBody(host).hidden).toBe(true);
  });

  it("键盘可聚焦", () => {
    const host = mount(createElement(Harness, { initial: false }));
    const btn = getButton(host);
    expect(btn.tagName).toBe("BUTTON");
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.hasAttribute("tabindex")).toBe(false);
    btn.focus();
    expect(document.activeElement).toBe(btn);
  });
});
