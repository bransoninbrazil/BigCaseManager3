// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CalendarView } from "./CalendarView";
import { createCalendarPrefs } from "./calendar-prefs";
import { createFakeCalendarPort, emptyList, entry, fixed, routine, type FakeCalendarPort } from "./calendar-fixtures";
import type { CalendarDayListVM } from "./calendar-port";
import { ServicesContext, type Route, type ViewServices } from "../shared/services";
import { createFakeStoreBag, createRealClock, itemRow } from "../shared/testing";
import type { CaseRow } from "../../modules/store/contract";

const writable = { kind: "sandbox" as const, root: "", writable: true, sandboxExists: true };
let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllGlobals();
});
function mount(port: FakeCalendarPort, go: (r: Route) => void = () => {}, tz?: string): HTMLElement {
  const prefs = createCalendarPrefs();
  const { store } = createFakeStoreBag({ source: writable });
  const clock = createRealClock(tz === undefined ? {} : { tz });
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
const click = (el: Element): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

const CASE = { caseId: "c1", name: "甲公司年审", due: "2026-01-05" } as unknown as CaseRow;

describe("calendar a004 ui", () => {
  it("counts 与大事项区", () => {
    const port = createFakeCalendarPort({
      list: (day) => ({
        ...emptyList(day),
        counts: { open: 4, done: 9 },
        open: { items: [itemRow({ recordId: "i1", work: "甲公司申报" })], fixed: [], cases: [CASE] },
      }),
    });
    const h = mount(port);
    expect(q(h, '.bcm2-seg[data-role="list-tab"] button[data-value="open"] .bcm2-count').textContent).toBe("4");
    expect(q(h, '.bcm2-seg[data-role="list-tab"] button[data-value="done"] .bcm2-count').textContent).toBe("9");
    expect(q(h, ".bcm2-cal-upper-title .bcm2-count").textContent).toBe("2");
    const row = q(h, 'article.bcm2-cal-case[data-case-id="c1"]');
    expect(row).toBeTruthy();
    expect(q(row, ".bcm2-cal-case-title").textContent).toBe("甲公司年审");
  });

  it("checkable", () => {
    const port = createFakeCalendarPort({
      list: (day) => ({
        ...emptyList(day),
        open: {
          items: [],
          fixed: [
            fixed({ rowId: "d1", kind: "daily", actId: null, title: "乙公司日报", checkable: false }),
            fixed({ rowId: "r1#a1", title: "甲公司周会", checkable: true }),
          ],
        },
      }),
    });
    const h = mount(port);
    const d1 = q(h, 'article.bcm2-row[data-row-id="d1"]');
    expect(d1.getAttribute("data-locked")).toBe("true");
    const d1dot = q(d1, "button.bcm2-dot") as HTMLButtonElement;
    expect(d1dot.disabled).toBe(true);
    expect(d1dot.title).toBe("只能打卡今天");
    const r1 = q(h, 'article.bcm2-row[data-row-id="r1#a1"]');
    expect(r1.getAttribute("data-locked")).toBeNull();
    const r1dot = q(r1, "button.bcm2-dot") as HTMLButtonElement;
    expect(r1dot.disabled).toBe(false);
  });

  it("当地时刻", () => {
    const port = createFakeCalendarPort({
      list: (day) => ({
        ...emptyList(day),
        open: {
          items: [],
          fixed: [fixed({ rowId: "r2#a2", title: "乙公司周会", time: "18:00", zone: "America/Sao_Paulo" })],
        },
      }),
    });
    const h = mount(port);
    expect(h.querySelector(".bcm2-cal-fixed-local")).toBeNull();
    const zone = q(h, 'article.bcm2-row[data-row-id="r2#a2"] .bcm2-row-zone');
    expect(q(zone, ".bcm2-row-zone-name").textContent).toBe("巴西");
    expect(q(zone, ".bcm2-row-zone-local").textContent).toBe("当地 05:00");
    expect(zone.getAttribute("title")).toBe("America/Sao_Paulo");
  });

  it("下一个用数据层 nextTime（null 不显示）；页头时区例行不显示时区列", () => {
    const port = createFakeCalendarPort({
      list: (day) => ({
        ...emptyList(day),
        nextTime: null,
        open: {
          items: [],
          fixed: [
            fixed({ rowId: "sh#a1", title: "甲公司日报", time: "17:30", zone: "Asia/Shanghai" }),
            fixed({ rowId: "sp#a1", title: "乙公司周会", time: "08:00", zone: "America/Sao_Paulo" }),
          ],
        },
      }),
    });
    const h = mount(port, () => {}, "America/Sao_Paulo");
    expect(q(h, 'article.bcm2-row[data-row-id="sh#a1"] .bcm2-row-zone-name').textContent).toBe("中国");
    expect(q(h, 'article.bcm2-row[data-row-id="sh#a1"] .bcm2-row-zone-local').textContent).toBe("当地 06:30");
    expect(h.querySelector('article.bcm2-row[data-row-id="sp#a1"] .bcm2-row-zone')).toBeNull();
    click(q(h, ".bcm2-today-bottom-toggle"));
    expect(q(h, ".bcm2-today-bottom-title").textContent).toBe("例行·日常");
  });

  it("条目键盘", () => {
    const port = createFakeCalendarPort({
      days: [{ day: "2026-01-07", entries: [entry({ key: "e1", title: "甲公司申报", due: "2026-01-07" })], routines: [] }],
    });
    const h = mount(port);
    const el = q(h, ".bcm2-cal-entry");
    expect(el.tabIndex).toBe(0);
    const spy = vi.fn();
    el.addEventListener("click", spy);
    act(() => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    expect(spy).toHaveBeenCalledTimes(2);
    act(() => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("触屏圆点", () => {
    vi.stubGlobal("matchMedia", (m: string) => ({
      matches: m === "(pointer: coarse)",
      media: m,
      addEventListener() {},
      removeEventListener() {},
    }));
    const port = createFakeCalendarPort({
      days: [
        {
          day: "2026-01-07",
          entries: [],
          routines: [routine({ rowId: "r9#a9", recordId: "r9", actId: "a9", title: "乙公司巡检" })],
        },
      ],
    });
    const go = vi.fn();
    const h = mount(port, go);
    const dot = q(h, "button.bcm2-cal-dot");
    click(dot);
    expect(go).not.toHaveBeenCalled();
    expect(h.querySelector(".bcm2-cal-card")).toBeTruthy();
    click(dot);
    expect(go).toHaveBeenCalledWith({ view: "routine", focus: "a9" });
  });

  it("鼠标圆点", () => {
    const port = createFakeCalendarPort({
      days: [
        {
          day: "2026-01-07",
          entries: [],
          routines: [routine({ rowId: "r9#a9", recordId: "r9", actId: "a9", title: "乙公司巡检" })],
        },
      ],
    });
    const go = vi.fn();
    const h = mount(port, go);
    click(q(h, "button.bcm2-cal-dot"));
    expect(go).toHaveBeenCalledWith({ view: "routine", focus: "a9" });
  });
});
