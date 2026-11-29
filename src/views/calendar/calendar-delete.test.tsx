// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CalendarView } from "./CalendarView";
import { createFakeCalendarPort, emptyList, fixed, type FakeCalendarPort } from "./calendar-fixtures";
import type { CalendarDayListVM } from "./calendar-port";
import type { TodayWrite } from "../today/today-port";
import { ServicesContext, type ViewServices } from "../shared/services";
import { createFakeStoreBag, createRealClock, itemRow } from "../shared/testing";

const writable = { kind: "sandbox" as const, root: "", writable: true, sandboxExists: true };
let root: Root | null = null;
let host: HTMLElement | null = null;
let layer: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  layer?.remove();
  root = null;
  host = null;
  layer = null;
});

function mount(port: FakeCalendarPort): HTMLElement {
  const { store } = createFakeStoreBag({ source: writable });
  const clock = createRealClock();
  layer = document.createElement("div");
  document.body.appendChild(layer);
  const services: ViewServices = {
    store,
    clock,
    tz: clock.deviceTimeZone(),
    errorText: (e) => e.code,
    go: () => {},
    layer,
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root?.render(
      createElement(
        ServicesContext.Provider,
        { value: services },
        createElement(CalendarView, { port }),
      ),
    ),
  );
  return host;
}

const q = (h: ParentNode, sel: string): HTMLElement => {
  const el = h.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(sel);
  return el;
};

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

const LIST = (day: string): CalendarDayListVM => ({
  ...emptyList(day),
  open: {
    items: [itemRow({ recordId: "i1", work: "甲公司申报" })],
    fixed: [fixed({ rowId: "rt1#a1", recordId: "rt1", title: "甲公司周会", time: "08:30" })],
  },
});

describe("calendar delete", () => {
  it("删除带撤销", async () => {
    const port = createFakeCalendarPort({ list: LIST });
    const deleted: string[] = [];
    const undone: number[] = [];
    port.deleteItem = (id: string): Promise<TodayWrite> => {
      deleted.push(id);
      return Promise.resolve({
        ok: true,
        undo: () => {
          undone.push(1);
          return Promise.resolve({ ok: true });
        },
      });
    };
    const h = mount(port);
    act(() => q(h, 'button[data-role="delete"]').click());
    await flush();
    expect(deleted).toEqual(["i1"]);
    if (!layer) throw new Error("layer");
    expect(q(layer, ".bcm2-toast span").textContent).toBe("已移入回收站");
    const undoBtn = q(layer, ".bcm2-toast-undo");
    act(() => undoBtn.click());
    await flush();
    expect(undone.length).toBe(1);
  });

  it("无 undo 时", async () => {
    const port = createFakeCalendarPort({ list: LIST });
    port.deleteItem = (): Promise<TodayWrite> => Promise.resolve({ ok: true });
    const h = mount(port);
    act(() => q(h, 'button[data-role="delete"]').click());
    await flush();
    if (!layer) throw new Error("layer");
    expect(q(layer, ".bcm2-toast span").textContent).toBe("已移入回收站");
    expect(layer.querySelector(".bcm2-toast-undo")).toBeNull();
  });

  it("删除失败", async () => {
    const port = createFakeCalendarPort({ list: LIST });
    port.deleteItem = (): Promise<TodayWrite> => Promise.resolve({ ok: false, message: "写失败" });
    const h = mount(port);
    act(() => q(h, 'button[data-role="delete"]').click());
    await flush();
    if (!layer) throw new Error("layer");
    expect(q(layer, ".bcm2-toast span").textContent).toBe("写失败");
  });

  it("跳过按钮", () => {
    const port = createFakeCalendarPort({ list: LIST });
    const h = mount(port);
    const btn = q(h, 'article.bcm2-row[data-row-id="rt1#a1"] button[data-role="skip"]');
    expect(btn.getAttribute("data-icon")).toBe("skip-forward");
    expect(btn.getAttribute("aria-label")).toBe("只跳过今天");
    expect(btn.getAttribute("title")).toBe("只跳过今天");
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });
});
