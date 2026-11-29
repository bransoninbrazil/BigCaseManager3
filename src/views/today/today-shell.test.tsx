// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach } from "vitest";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createFakeStoreBag, createFakeClock, renderWithServices } from "../shared/testing";
import { TodayView } from "./TodayView";

const mounted: Array<{ root: Root; host: HTMLElement }> = [];
afterEach(() => {
  for (const { root, host } of mounted.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
  document.querySelectorAll(".bcm2-layer").forEach((el) => el.remove());
});
function mount(): HTMLElement {
  const bag = createFakeStoreBag();
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(renderWithServices(bag.store, createFakeClock(), createElement(TodayView))));
  mounted.push({ root, host });
  return host;
}
function q<T extends Element = HTMLElement>(scope: ParentNode, sel: string): T {
  const el = scope.querySelector<T>(sel);
  if (!el) throw new Error(`not found: ${sel}`);
  return el;
}
function dragOver(target: HTMLElement): void {
  const ev = new Event("dragover", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", {
    value: { types: ["text/bcm2-item"], dropEffect: "none", getData: () => "r1", setData: () => {} },
  });
  act(() => { target.dispatchEvent(ev); });
}

describe("TodayView 外壳", () => {
  it("四张卡顺序、标题、空态与计数", () => {
    const host = mount();
    const cards = Array.from(host.querySelectorAll("section.bcm2-today-card"));
    expect(cards.map((s) => s.getAttribute("data-bucket"))).toEqual([
      "overdue",
      "today",
      "tomorrow",
      "dayAfter",
    ]);
    expect(cards.map((s) => q(s, "h3.bcm2-today-card-title").textContent)).toEqual([
      "已逾期",
      "今天",
      "明天",
      "后天",
    ]);
    for (const card of cards) {
      expect(q(card, "p.bcm2-today-empty").textContent).toBe("暂无");
      expect(q(card, ".bcm2-today-card-head .bcm2-count").textContent).toBe("0");
    }
  });

  it("筛选「谁」默认全部，点击我的切换", () => {
    const host = mount();
    const who = q(host, '[data-role="who"]');
    const mine = q<HTMLButtonElement>(who, '[data-value="mine"]');
    const others = q<HTMLButtonElement>(who, '[data-value="others"]');
    const all = q<HTMLButtonElement>(who, '[data-value="all"]');
    expect(all.getAttribute("aria-pressed")).toBe("true");
    act(() => mine.click());
    expect(mine.getAttribute("aria-pressed")).toBe("true");
    expect(all.getAttribute("aria-pressed")).toBe("false");
    expect([mine.firstChild?.textContent, others.firstChild?.textContent, all.firstChild?.textContent]).toEqual([
      "我的",
      "其他人的",
      "全部",
    ]);
    expect(mine.querySelector(".bcm2-count")?.textContent).toBe("0");
  });

  it("没有设置重点二级分类时只显示现有分类", () => {
    const host = mount();
    const primary = q(host, '[data-role="primary"]');
    const allChip = q<HTMLButtonElement>(primary, '[data-value=""]');
    expect(allChip.getAttribute("aria-pressed")).toBe("true");
    expect(primary.querySelector('[data-value="priority"]')).toBeNull();
  });

  it("底部分区可收起", () => {
    const host = mount();
    const section = q(host, "section.bcm2-today-bottom");
    const toggle = q<HTMLButtonElement>(section, "button.bcm2-today-bottom-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(q(section, ".bcm2-today-bottom-title").textContent).toBe("例行·日常");
    act(() => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(section.getAttribute("data-collapsed")).toBe("true");
    expect(q<HTMLElement>(section, "div.bcm2-today-bottom-body").hidden).toBe(true);
  });

  it("拖进已逾期被拒", () => {
    const host = mount();
    const overdue = q(host, 'section.bcm2-today-card[data-bucket="overdue"]');
    dragOver(overdue);
    expect(overdue.getAttribute("data-drop")).toBe("deny");
  });
});
