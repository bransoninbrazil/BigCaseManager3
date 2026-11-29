// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CalendarView } from "./CalendarView";
import { createCalendarPrefs, type CalendarPrefs } from "./calendar-prefs";
import { NOT_READY_TEXT } from "./calendar-layout";
import { createFakeCalendarPort, entry, type FakeCalendarPort } from "./calendar-fixtures";
import type { CalendarDayVM } from "./calendar-port";
import type { TodayWrite } from "../today/today-port";
import { createFakeStoreBag, createRealClock, emptyOptions, renderWithServices } from "../shared/testing";

const writable = { kind: "sandbox" as const, root: "", writable: true, sandboxExists: true };
let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});
function mount(port: FakeCalendarPort, saved: CalendarPrefs[] = []): HTMLElement {
  const prefs = createCalendarPrefs({ load: () => undefined, save: (p) => { saved.push(p); } });
  const { store } = createFakeStoreBag({ source: writable });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(renderWithServices(store, createRealClock(), createElement(CalendarView, { port, prefs }))));
  return host;
}
const q = (h: HTMLElement, sel: string): HTMLElement => {
  const el = h.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(sel);
  return el;
};
const click = (el: Element, type = "click"): void => {
  act(() => { el.dispatchEvent(new MouseEvent(type, { bubbles: true })); });
};
function drop(el: Element, recordId: string): void {
  const ev = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", {
    value: { types: ["text/bcm2-item"], dropEffect: "", getData: (t: string) => (t === "text/bcm2-item" ? recordId : "") },
  });
  act(() => { el.dispatchEvent(ev); });
}
const flush = async (): Promise<void> => {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};
const DAYS: CalendarDayVM[] = [{
  day: "2026-01-10",
  routines: [],
  entries: [
    entry({ key: "e2", title: "乙公司归档", done: true }),
    entry({ key: "e1", title: "甲公司申报", due: "2026-01-10T09:30:00.000+08:00" }),
  ],
}];

describe("CalendarView 网格", () => {
  it("月视图标题、周数、加载范围与图例", () => {
    const port = createFakeCalendarPort({
      options: emptyOptions({
        primaries: ["行程", "工作"],
        primaryColors: { 行程: "trip", 工作: "work" },
        priorityColorKey: "c3",
      }),
    });
    const h = mount(port);
    expect(q(h, ".bcm2-cal-title").textContent).toBe("2026年1月");
    expect(h.querySelectorAll(".bcm2-cal-week").length).toBe(5);
    expect(port.calls.load[0]).toEqual({ from: "2025-12-28", to: "2026-01-31", who: "all", mode: "month", anchor: "2026-01-05" });
    const legend = Array.from(h.querySelectorAll(".bcm2-cal-legend-item")).map((el) => el.textContent);
    expect(legend).toEqual(["行程", "工作", "重点"]);
  });

  it("ready false 显示未就绪，默认不显示", () => {
    const notReady = mount(createFakeCalendarPort({ ready: false }));
    expect(q(notReady, ".bcm2-cal-pending").textContent).toBe(NOT_READY_TEXT);
    const ready = mount(createFakeCalendarPort());
    expect(ready.querySelector(".bcm2-cal-pending")).toBeNull();
  });

  it("格内顺序、完成标记与时刻", () => {
    const h = mount(createFakeCalendarPort({ days: DAYS }));
    const cell = q(h, '.bcm2-cal-cell[data-day="2026-01-10"]');
    const ids = Array.from(cell.querySelectorAll(".bcm2-cal-entry")).map((el) => el.getAttribute("data-record-id"));
    expect(ids).toEqual(["e1", "e2"]);
    const e2 = q(cell, '.bcm2-cal-entry[data-record-id="e2"]');
    expect(e2.getAttribute("data-done")).toBe("true");
    const e1 = q(cell, '.bcm2-cal-entry[data-record-id="e1"]');
    expect(q(e1, ".bcm2-cal-entry-time").textContent).toBe("09:30");
  });

  it("单击不切换当天列表，双击切换", () => {
    const port = createFakeCalendarPort({ days: DAYS });
    const h = mount(port);
    const cell = q(h, '.bcm2-cal-cell[data-day="2026-01-10"]');
    click(cell);
    expect(q(h, ".bcm2-cal-list").getAttribute("data-day")).toBe("2026-01-05");
    click(cell, "dblclick");
    expect(q(h, ".bcm2-cal-list").getAttribute("data-day")).toBe("2026-01-10");
    expect(port.calls.loadDay[port.calls.loadDay.length - 1]).toEqual({ day: "2026-01-10", who: "all" });
  });

  it("拖到某天改日期", async () => {
    const port = createFakeCalendarPort({ days: DAYS });
    const h = mount(port);
    drop(q(h, '.bcm2-cal-cell[data-day="2026-01-20"]'), "e1");
    await flush();
    expect(port.calls.move).toEqual([{
      ref: { source: "item", recordId: "e1", due: "2026-01-10T09:30:00.000+08:00" },
      day: "2026-01-20",
    }]);
  });

  it("失败显示重试，重试成功后清除", async () => {
    const replies: TodayWrite[] = [{ ok: false, message: "写失败" }];
    const port = createFakeCalendarPort({ days: DAYS, moveReplies: replies });
    const h = mount(port);
    drop(q(h, '.bcm2-cal-cell[data-day="2026-01-20"]'), "e1");
    await flush();
    const e1 = q(h, '.bcm2-cal-entry[data-record-id="e1"]');
    expect(e1.getAttribute("data-state")).toBe("failed");
    const retry = q(e1, ".bcm2-failed .bcm2-retry");
    click(retry);
    await flush();
    expect(port.calls.move.length).toBe(2);
    expect(port.calls.move[1]).toEqual(port.calls.move[0]);
    expect(q(h, '.bcm2-cal-entry[data-record-id="e1"]').querySelector(".bcm2-failed")).toBeNull();
  });

  it("比例切换并保存", () => {
    const saved: CalendarPrefs[] = [];
    const h = mount(createFakeCalendarPort(), saved);
    click(q(h, '[data-role="scale"] button[data-value="80"]'));
    expect(q(h, ".bcm2-cal-grid").getAttribute("data-scale")).toBe("80");
    expect(saved[saved.length - 1]?.scale).toBe("80");
  });

  it("月/周切换与上一周", () => {
    const saved: CalendarPrefs[] = [];
    const h = mount(createFakeCalendarPort(), saved);
    click(q(h, '[data-role="mode"] button[data-value="week"]'));
    expect(h.querySelectorAll(".bcm2-cal-week").length).toBe(1);
    expect(q(h, ".bcm2-cal-title").textContent).toBe("2026年1月4日 – 1月10日");
    expect(saved[saved.length - 1]?.mode).toBe("week");
    click(q(h, '[data-role="prev"]'));
    expect(q(h, ".bcm2-cal-title").textContent).toBe("2025年12月28日 – 1月3日");
  });

  it("切换谁的触发重新加载", () => {
    const port = createFakeCalendarPort({ days: DAYS });
    const h = mount(port);
    click(q(h, '[data-role="who"] button[data-value="mine"]'));
    expect(port.calls.load[port.calls.load.length - 1]?.who).toBe("mine");
    expect(port.calls.loadDay[port.calls.loadDay.length - 1]?.who).toBe("mine");
  });
});
