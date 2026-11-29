// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { FlowResult, DoneResult } from "../../modules/store/contract";
import { decodePrefs, DEFAULT_PREFS } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

function memoryPrefs(initial: unknown = null): { store: Record<string, string>; prefs: { load(key: string): unknown; save(key: string, data: string): void } } {
  const store: Record<string, string> = {};
  if (initial !== null) store["bcm2:prefs"] = typeof initial === "string" ? initial : JSON.stringify(initial);
  return {
    store,
    prefs: {
      load: (key) => (key in store ? store[key] : null),
      save: (key, data) => { store[key] = data; },
    },
  };
}

function result(): FlowResult {
  return {
    view: "flow",
    rows: [],
    groups: [],
    counts: { visible: 0, status: { open: 0, done: 0, all: 0 }, who: { mine: 0, others: 0, all: 0 }, botsHidden: 0 },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" }, priorityColorKey: "c1" }),
    revision: 0,
  };
}

function doneResult(): DoneResult {
  return { view: "done", days: [], rows: [], counts: { visible: 0, botsHidden: 0 }, options: emptyOptions(), revision: 0 };
}

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.querySelectorAll(".bcm2-layer").forEach((el) => el.remove());
});

function mount(
  store: ReturnType<typeof createFakeStoreBag>["store"],
  mem: ReturnType<typeof memoryPrefs> | null,
): { container: HTMLElement; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(
      renderWithServices(store, createFakeClock(), createElement(FlowView), mem ? { prefs: mem.prefs } : {}),
    );
  });
  return { container, unmount() { act(() => root.unmount()); container.remove(); } };
}

describe("flow prefs", () => {
  it("defaults to who=all and status=open when nothing stored", () => {
    const mem = memoryPrefs();
    const bag = createFakeStoreBag({ queryFlow: () => result() });
    const { container } = mount(bag.store, mem);
    const whoAll = container.querySelector('.bcm2-seg[data-role="who"] [data-value="all"]');
    const statusOpen = container.querySelector('.bcm2-seg[data-role="status"] [data-value="open"]');
    expect(whoAll?.getAttribute("aria-pressed")).toBe("true");
    expect(statusOpen?.getAttribute("aria-pressed")).toBe("true");
  });

  it("persists who=mine after clicking 我的", () => {
    const mem = memoryPrefs();
    const bag = createFakeStoreBag({ queryFlow: () => result() });
    const { container } = mount(bag.store, mem);
    const mine = container.querySelector('.bcm2-seg[data-role="who"] [data-value="mine"]');
    expect(mine).not.toBeNull();
    act(() => {
      (mine as HTMLElement).click();
    });
    const raw = mem.store["bcm2:prefs"];
    expect(raw).toBeTruthy();
    const decoded = decodePrefs(raw);
    expect(decoded.flow.who).toBe("mine");
    expect(decoded.flow.status).toBe("open");
  });

  it("restores stored prefs and routes status=done to queryDone", () => {
    const mem = memoryPrefs({ v: 1, flow: { primary: "work", priority: false, who: "mine", status: "done", secondary: null }, done: { primary: "work", priority: false, who: "mine" }, tab: null });
    let doneCalls = 0;
    const bag = createFakeStoreBag({
      queryFlow: () => result(),
      queryDone: () => { doneCalls += 1; return doneResult(); },
    });
    const { container } = mount(bag.store, mem);
    const mine = container.querySelector('.bcm2-seg[data-role="who"] [data-value="mine"]');
    const done = container.querySelector('.bcm2-seg[data-role="status"] [data-value="done"]');
    expect(mine?.getAttribute("aria-pressed")).toBe("true");
    expect(done?.getAttribute("aria-pressed")).toBe("true");
    const doneGroup = container.querySelector('div.bcm2-groups[data-group-by="done-on"]');
    expect(doneGroup !== null || doneCalls > 0).toBe(true);
  });

  it("falls back to defaults on bad stored value", () => {
    const mem = memoryPrefs("not-json");
    const bag = createFakeStoreBag({ queryFlow: () => result() });
    const { container } = mount(bag.store, mem);
    const whoAll = container.querySelector('.bcm2-seg[data-role="who"] [data-value="all"]');
    const statusOpen = container.querySelector('.bcm2-seg[data-role="status"] [data-value="open"]');
    expect(whoAll?.getAttribute("aria-pressed")).toBe("true");
    expect(statusOpen?.getAttribute("aria-pressed")).toBe("true");
    expect(DEFAULT_PREFS.flow.who).toBe("all");
    expect(DEFAULT_PREFS.flow.status).toBe("open");
  });

  it("does not touch localStorage when no prefs storage is provided", () => {
    const bag = createFakeStoreBag({ queryFlow: () => result() });
    const { container } = mount(bag.store, null);
    const mine = container.querySelector('.bcm2-seg[data-role="who"] [data-value="mine"]');
    expect(mine).not.toBeNull();
    act(() => {
      (mine as HTMLElement).click();
    });
    expect(window.localStorage.length).toBe(0);
  });
});
