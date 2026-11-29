// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CalendarGrid, monthWeeks, weekOf, type CalendarGridProps } from "./contract";
import { FIXED_TODAY } from "./fixtures";

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(p: Partial<CalendarGridProps>): HTMLElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const props: CalendarGridProps = {
    mode: "month",
    scale: "max",
    weeks: monthWeeks(2026, 11, FIXED_TODAY),
    expandedDay: null,
    selectedDay: null,
    itemsOf: () => [],
    onExpand: () => {},
    onSelect: () => {},
    ...p,
  };
  act(() => root?.render(createElement(CalendarGrid, props)));
  return host;
}

const items = (n: number): ReactNode[] =>
  Array.from({ length: n }, (_, i) => createElement("span", { key: i, className: "it" }, `甲公司${i}`));

const cell = (h: HTMLElement, day: string): HTMLElement => {
  const c = h.querySelector<HTMLElement>(`.bcm2-cal-cell[data-day="${day}"]`);
  if (!c) throw new Error(day);
  return c;
};

function fireDrag(el: HTMLElement, type: "dragover" | "drop"): void {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", {
    value: {
      types: ["text/bcm2-item"],
      dropEffect: "",
      getData: (t: string) => (t === "text/bcm2-item" ? "rec-1" : ""),
    },
  });
  act(() => {
    el.dispatchEvent(ev);
  });
}

function click(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function dblclick(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
}

describe("CalendarGrid", () => {
  it("月视图 2026-11 结构", () => {
    const h = render({});
    const rootEl = h.querySelector<HTMLElement>(".bcm2-cal-grid");
    expect(rootEl?.dataset.mode).toBe("month");
    expect(rootEl?.dataset.scale).toBe("max");
    const weekdays = Array.from(h.querySelectorAll(".bcm2-cal-weekday")).map((e) => e.textContent);
    expect(weekdays).toEqual(["日", "一", "二", "三", "四", "五", "六"]);
    expect(h.querySelectorAll(".bcm2-cal-week").length).toBe(5);
    expect(h.querySelectorAll(".bcm2-cal-cell").length).toBe(35);
    expect(cell(h, "2026-12-01").dataset.inMonth).toBe("false");
    const todays = Array.from(h.querySelectorAll<HTMLElement>('.bcm2-cal-cell[data-today="true"]'));
    expect(todays.length).toBe(1);
    expect(todays[0]?.dataset.day).toBe("2026-11-16");
  });

  it("周视图 scale 80", () => {
    const h = render({ mode: "week", scale: "80", weeks: [weekOf("2026-11-18", FIXED_TODAY)] });
    const rootEl = h.querySelector<HTMLElement>(".bcm2-cal-grid");
    expect(rootEl?.dataset.scale).toBe("80");
    expect(rootEl?.dataset.mode).toBe("week");
    expect(h.querySelectorAll(".bcm2-cal-cell").length).toBe(7);
  });

  it("折叠超过 3 条", () => {
    const h = render({
      itemsOf: (day) => (day === "2026-11-10" ? items(5) : []),
    });
    const c = cell(h, "2026-11-10");
    expect(c.querySelectorAll(".it").length).toBe(3);
    expect(c.querySelector(".bcm2-cal-more")?.textContent).toBe("+2");
    expect(cell(h, "2026-11-11").querySelector(".bcm2-cal-more")).toBeNull();
  });

  it("单击多条格与空格", () => {
    const onExpand = vi.fn();
    const onSelect = vi.fn();
    const h = render({
      itemsOf: (day) => (day === "2026-11-10" ? items(5) : []),
      onExpand,
      onSelect,
    });
    click(cell(h, "2026-11-10"));
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(onExpand).toHaveBeenCalledWith("2026-11-10");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("单击空格收起其他格", () => {
    const onExpand = vi.fn();
    const h = render({ expandedDay: "2026-11-10", onExpand });
    click(cell(h, "2026-11-11"));
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(onExpand).toHaveBeenCalledWith(null);
  });

  it("单击空格且无展开不调 onExpand", () => {
    const onExpand = vi.fn();
    const h = render({ expandedDay: null, onExpand });
    click(cell(h, "2026-11-11"));
    expect(onExpand).not.toHaveBeenCalled();
  });

  it("点 +N 只调一次", () => {
    const onExpand = vi.fn();
    const h = render({
      itemsOf: (day) => (day === "2026-11-10" ? items(5) : []),
      onExpand,
    });
    const more = cell(h, "2026-11-10").querySelector<HTMLElement>(".bcm2-cal-more");
    if (!more) throw new Error("more");
    click(more);
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(onExpand).toHaveBeenCalledWith("2026-11-10");
  });

  it("拉长格展开与收起", () => {
    const onExpand = vi.fn();
    const h = render({
      expandedDay: "2026-11-10",
      itemsOf: (day) => (day === "2026-11-10" ? items(5) : []),
      onExpand,
    });
    const c = cell(h, "2026-11-10");
    expect(c.dataset.expanded).toBe("true");
    expect(c.querySelectorAll(".it").length).toBe(5);
    expect(c.querySelector(".bcm2-cal-more")).toBeNull();
    const collapse = c.querySelector<HTMLElement>(".bcm2-cal-collapse");
    if (!collapse) throw new Error("collapse");
    click(collapse);
    expect(onExpand).toHaveBeenLastCalledWith(null);
    expect(c.dataset.scroll).toBeUndefined();
  });

  it("拉长格 15 条可滚动", () => {
    const h = render({
      expandedDay: "2026-11-10",
      itemsOf: (day) => (day === "2026-11-10" ? items(15) : []),
    });
    expect(cell(h, "2026-11-10").dataset.scroll).toBe("true");
  });

  it("双击选中与选中态", () => {
    const onSelect = vi.fn();
    const h = render({ onSelect });
    dblclick(cell(h, "2026-11-03"));
    expect(onSelect).toHaveBeenCalledWith("2026-11-03");
  });

  it("selectedDay 标记", () => {
    const h = render({ selectedDay: "2026-11-03" });
    expect(cell(h, "2026-11-03").dataset.selected).toBe("true");
  });

  it("cornerOf 角标", () => {
    const h = render({
      cornerOf: (day) => (day === "2026-11-05" ? createElement("i", { className: "dot" }) : null),
    });
    expect(cell(h, "2026-11-05").querySelector(".bcm2-cal-corner .dot")).not.toBeNull();
    expect(cell(h, "2026-11-06").querySelector(".bcm2-cal-corner")).toBeNull();
  });

  it("拖放 over 与 drop", () => {
    const onDropData = vi.fn();
    const h = render({ dropType: "text/bcm2-item", onDropData });
    const c = cell(h, "2026-11-20");
    fireDrag(c, "dragover");
    expect(c.dataset.drop).toBe("over");
    fireDrag(c, "drop");
    expect(onDropData).toHaveBeenCalledWith("2026-11-20", "rec-1");
    expect(c.dataset.drop).toBeUndefined();
  });

  it("无 dropType 不标记", () => {
    const h = render({});
    const c = cell(h, "2026-11-20");
    fireDrag(c, "dragover");
    expect(c.dataset.drop).toBeUndefined();
  });

  it.each([
    { year: 2026, month: 2, rows: 4, first: "2026-02-01", last: "2026-02-28" },
    { year: 2026, month: 11, rows: 5, first: "2026-11-01", last: "2026-12-05" },
    { year: 2026, month: 8, rows: 6, first: "2026-07-26", last: "2026-09-05" },
  ])("月视图 $year-$month 实际 $rows 行，不补空周", ({ year, month, rows, first, last }) => {
    const h = render({ weeks: monthWeeks(year, month, FIXED_TODAY) });
    const grid = h.querySelector<HTMLElement>(".bcm2-cal-grid");
    expect(grid?.dataset.rows).toBe(String(rows));
    expect(grid?.style.getPropertyValue("--bcm2-cal-rows")).toBe(String(rows));
    expect(h.querySelectorAll(".bcm2-cal-week").length).toBe(rows);
    expect(h.querySelectorAll(".bcm2-cal-cell").length).toBe(rows * 7);
    const cells = h.querySelectorAll<HTMLElement>(".bcm2-cal-cell");
    expect(cells[0]?.dataset.day).toBe(first);
    expect(cells[cells.length - 1]?.dataset.day).toBe(last);
  });

  it("周视图 1 行", () => {
    const h = render({ mode: "week", weeks: [weekOf("2026-11-18", FIXED_TODAY)] });
    expect(h.querySelector<HTMLElement>(".bcm2-cal-grid")?.dataset.rows).toBe("1");
  });

  it("stacked 周视图：每天一行 role=row，含 rowheader 星期与 gridcell，无 display:contents 包裹层", () => {
    const h = render({ mode: "week", stacked: true, weeks: [weekOf("2026-11-18", FIXED_TODAY)] });
    const grid = h.querySelector<HTMLElement>(".bcm2-cal-grid");
    expect(grid?.dataset.stacked).toBe("true");
    expect(grid?.dataset.rows).toBe("7");
    expect(h.querySelector(".bcm2-cal-weekdays")).toBeNull();
    expect(h.querySelector(".bcm2-cal-week")).toBeNull();
    const rows = Array.from(h.querySelectorAll<HTMLElement>('.bcm2-cal-dayrow[role="row"]'));
    expect(rows.length).toBe(7);
    expect(rows.map((r) => r.querySelector('[role="rowheader"]')?.textContent)).toEqual(["日", "一", "二", "三", "四", "五", "六"]);
    expect(rows.map((r) => r.querySelector<HTMLElement>('[role="gridcell"]')?.dataset.day)).toEqual([
      "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21",
    ]);
  });

  it("stacked 对月视图无效", () => {
    const h = render({ stacked: true });
    expect(h.querySelector<HTMLElement>(".bcm2-cal-grid")?.dataset.stacked).toBeUndefined();
    expect(h.querySelectorAll(".bcm2-cal-week").length).toBe(5);
  });
});
