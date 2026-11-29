// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { FlowResult, FlowSpec, DoneSpec } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

function result(): FlowResult {
  return {
    view: "flow",
    rows: [],
    groups: [],
    counts: {
      visible: 0,
      status: { open: 0, done: 0, all: 0 },
      who: { mine: 0, others: 0, all: 0 },
      botsHidden: 0,
    },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" }, priorityColorKey: "c1" }),
    revision: 0,
  };
}

function mount(store: ReturnType<typeof createFakeStoreBag>["store"]): { container: HTMLElement; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(renderWithServices(store, createFakeClock(), createElement(FlowView)));
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe("FlowView 筛选", () => {
  it("点状态只触发一次 query 且 spec 正确", () => {
    let q = 0;
    let d = 0;
    const specs: FlowSpec[] = [];
    const doneSpecs: DoneSpec[] = [];
    const bag = createFakeStoreBag({
      queryFlow: (spec) => {
        q += 1;
        specs.push(spec);
        return result();
      },
      queryDone: (spec) => {
        d += 1;
        doneSpecs.push(spec);
        return { view: "done", days: [], rows: [], counts: { visible: 0, botsHidden: 0 }, options: emptyOptions(), revision: 0 };
      },
    });
    const m = mount(bag.store);
    const before = q;
    const beforeDone = d;
    const btn = m.container.querySelector('.bcm2-seg[data-role="status"] button[data-value="done"]') as HTMLButtonElement;
    act(() => {
      btn.click();
    });
    expect(q - before).toBe(0);
    expect(d - beforeDone).toBe(1);
    expect(doneSpecs[doneSpecs.length - 1]?.view).toBe("done");
    m.unmount();
  });

  it("点谁只触发一次 query", () => {
    let q = 0;
    const specs: FlowSpec[] = [];
    const bag = createFakeStoreBag({
      queryFlow: (spec) => {
        q += 1;
        specs.push(spec);
        return result();
      },
    });
    const m = mount(bag.store);
    const before = q;
    const btn = m.container.querySelector('.bcm2-seg[data-role="who"] button[data-value="mine"]') as HTMLButtonElement;
    act(() => {
      btn.click();
    });
    expect(q - before).toBe(1);
    expect(specs[specs.length - 1]?.who).toBe("mine");
    m.unmount();
  });

  it("点一级与 重点", () => {
    let q = 0;
    const specs: FlowSpec[] = [];
    const bag = createFakeStoreBag({
      queryFlow: (spec) => {
        q += 1;
        specs.push(spec);
        return result();
      },
    });
    const m = mount(bag.store);
    const before = q;
    const chip = m.container.querySelector('.bcm2-chips[data-role="primary"] button[data-value="work"]') as HTMLButtonElement;
    act(() => {
      chip.click();
    });
    expect(q - before).toBe(1);
    expect(specs[specs.length - 1]?.primary).toBe("work");
    expect(specs[specs.length - 1]?.priority).toBe(false);
    const aim = m.container.querySelector('.bcm2-chips[data-role="primary"] button[data-value="priority"]') as HTMLButtonElement;
    const before2 = q;
    act(() => {
      aim.click();
    });
    expect(q - before2).toBe(1);
    expect(specs[specs.length - 1]?.priority).toBe(true);
    expect(specs[specs.length - 1]?.primary).toBeNull();
    m.unmount();
  });
});
