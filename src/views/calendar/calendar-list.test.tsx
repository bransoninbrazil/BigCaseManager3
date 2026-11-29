// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CalendarView } from "./CalendarView";
import { createCalendarPrefs, type CalendarPrefs } from "./calendar-prefs";
import { createFakeCalendarPort, emptyList, fixed, routine, type FakeCalendarPort } from "./calendar-fixtures";
import type { CalendarDayListVM } from "./calendar-port";
import { ServicesContext, type Route, type ViewServices } from "../shared/services";
import { createFakeStoreBag, createRealClock, itemRow } from "../shared/testing";

const writable = { kind: "sandbox" as const, root: "", writable: true, sandboxExists: true };
let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
});
function mount(port: FakeCalendarPort, go: (r: Route) => void = () => {}, saved: CalendarPrefs[] = []): HTMLElement {
  const prefs = createCalendarPrefs({ load: () => undefined, save: (p) => { saved.push(p); } });
  const { store } = createFakeStoreBag({ source: writable });
  const clock = createRealClock();
  const services: ViewServices = { store, clock, tz: clock.deviceTimeZone(), errorText: (e) => e.code, go, layer: null };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(createElement(ServicesContext.Provider, { value: services }, createElement(CalendarView, { port, prefs }))));
  return host;
}
const q = (h: ParentNode, sel: string): HTMLElement => {
  const el = h.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(sel);
  return el;
};
const click = (el: Element, type = "click"): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  });
};
const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};
function hover(el: Element): void {
  act(() => {
    el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, cancelable: true, pointerId: 1, relatedTarget: document.body }));
  });
}
const LIST = (day: string): CalendarDayListVM => ({
  ...emptyList(day),
  nextTime: "08:30",
  open: {
    items: [itemRow({ recordId: "i1", work: "甲公司申报" })],
    fixed: [
      fixed({ rowId: "rt1#a1", recordId: "rt1", title: "甲公司周会", time: "08:30", rule: "每周一", startDay: "2026-01-01" }),
      fixed({ rowId: "d1", recordId: "d1", kind: "daily", actId: null, title: "乙公司日报", time: "20:00" }),
    ],
  },
});

describe("calendar list", () => {
  it("上区显示未完事项·临时追加", () => {
    const port = createFakeCalendarPort({ list: LIST });
    const h = mount(port);
    expect(q(h, ".bcm2-cal-upper-title").textContent).toContain("未完事项·临时追加");
    expect(h.querySelector('article.bcm2-row[data-record-id="i1"]')).not.toBeNull();
    expect(q(h, ".bcm2-cal-src").textContent).toBe("未完事项");
  });

  it("下区可键盘聚焦并记住收起状态", () => {
    const port = createFakeCalendarPort({ list: LIST });
    const saved: CalendarPrefs[] = [];
    const h = mount(port, () => {}, saved);
    const toggle = q(h, ".bcm2-today-bottom-toggle");
    expect(toggle.tagName).toBe("BUTTON");
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(q(h, ".bcm2-today-bottom-body").hasAttribute("hidden")).toBe(true);
    expect(q(h, ".bcm2-today-bottom-title").textContent).toBe("例行·日常 · 下一个 08:30");
    expect(saved[saved.length - 1]?.bottomOpen).toBe(false);
  });

  it("今天可打卡", async () => {
    const port = createFakeCalendarPort({ list: LIST });
    const h = mount(port);
    const dot = q(h, 'article.bcm2-row[data-row-id="rt1#a1"] button.bcm2-dot');
    expect(dot.hasAttribute("disabled")).toBe(false);
    click(dot);
    await flush();
    expect(port.calls.check[0]).toEqual({ kind: "routine", recordId: "rt1", actId: "a1" });
  });

  it("非今天置灰", () => {
    const port = createFakeCalendarPort({ list: LIST });
    const h = mount(port);
    const cell = q(h, '.bcm2-cal-cell[data-day="2026-01-06"]');
    click(cell, "dblclick");
    const dot = q(h, 'article.bcm2-row[data-row-id="rt1#a1"] button.bcm2-dot');
    expect(dot.hasAttribute("disabled")).toBe(true);
    expect(dot.getAttribute("title")).toBe("只能打卡今天");
    const skip = q(h, 'article.bcm2-row[data-row-id="rt1#a1"] button[data-role="skip"]');
    expect(skip.hasAttribute("disabled")).toBe(true);
    expect(skip.getAttribute("title")).toBe("只能打卡今天");
  });

  it("去例行页", () => {
    const port = createFakeCalendarPort({ list: LIST });
    const go = vi.fn();
    const h = mount(port, go);
    const gotos = h.querySelectorAll(".bcm2-cal-goto");
    expect(gotos.length).toBe(1);
    click(gotos[0] as Element);
    expect(go).toHaveBeenCalledWith({ view: "routine", focus: "a1" });
  });

  it("铅笔：例行跳例行页，日常跳日常页", () => {
    const port = createFakeCalendarPort({ list: LIST });
    const go = vi.fn();
    const h = mount(port, go);
    const pens = h.querySelectorAll('article.bcm2-row[data-kind="routine"] button[data-role="edit"], article.bcm2-row[data-kind="daily"] button[data-role="edit"]');
    expect(pens.length).toBe(2);
    click(h.querySelector('article.bcm2-row[data-kind="routine"] button[data-role="edit"]') as Element);
    click(h.querySelector('article.bcm2-row[data-kind="daily"] button[data-role="edit"]') as Element);
    expect(go.mock.calls).toEqual([[{ view: "routine", focus: "a1" }], [{ view: "daily", focus: "d1" }]]);
  });

  it("例行圆点与悬停卡", () => {
    const port = createFakeCalendarPort({
      list: LIST,
      days: [
        {
          day: "2026-01-07",
          entries: [],
          routines: [routine({ rowId: "rt9#a9", recordId: "rt9", actId: "a9", title: "乙公司巡检", time: "09:00", zone: "America/Sao_Paulo" })],
        },
      ],
    });
    const go = vi.fn();
    const h = mount(port, go);
    const cell7 = q(h, '.bcm2-cal-cell[data-day="2026-01-07"]');
    const cell8 = q(h, '.bcm2-cal-cell[data-day="2026-01-08"]');
    expect(cell7.querySelector("button.bcm2-cal-dot")).not.toBeNull();
    expect(cell8.querySelector("button.bcm2-cal-dot")).toBeNull();
    vi.useFakeTimers();
    const zone = q(cell7, ".bcm2-cal-dot-zone");
    hover(zone);
    expect(h.querySelector(".bcm2-cal-card")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(h.querySelector(".bcm2-cal-card")).not.toBeNull();
    expect(q(h, ".bcm2-cal-card-local").textContent).toBe("当地 20:00");
    click(q(h, ".bcm2-cal-card-title"));
    expect(go).toHaveBeenCalledWith({ view: "routine", focus: "a9" });
  });
});
