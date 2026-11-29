// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { FlowResult, FlowSpec, DoneSpec } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

function makeResult(spec: FlowSpec): FlowResult {
  const n = spec.status === "done" ? 1 : 2;
  const rows = Array.from({ length: n }, (_, i) =>
    itemRow({ recordId: `r${i}`, short: "甲", work: "甲公司事项", rhythm: "每周", due: null, status: "未开始", owners: ["张三样例"], kind: "未完事项", primary: "work", colorKey: "work", caseId: "c1", caseName: "甲公司事项" }),
  );
  return {
    view: "flow",
    rows,
    groups: [
      flowGroup({
        primary: "work",
        secondary: "乙公司",
        colorKey: "work",
        case: caseRow({ caseId: "c1", name: "甲公司事项", primary: "work", secondary: "乙公司" }),
        rows,
      }),
    ],
    counts: {
      visible: n,
      status: { open: 2, done: 1, all: 3 },
      who: { mine: 2, others: 1, all: 3 },
      botsHidden: 4,
    },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } }),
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
      const layer = document.querySelector(".bcm2-layer");
      if (layer && layer.isConnected) layer.remove();
    },
  };
}

describe("FlowView 计数", () => {
  it("切换档位后行数等于 visible", () => {
    let d = 0;
    const doneSpecs: DoneSpec[] = [];
    const bag = createFakeStoreBag({
      queryFlow: (spec) => makeResult(spec),
      queryDone: (spec) => {
        d += 1;
        doneSpecs.push(spec);
        return { view: "done", days: [], rows: [], counts: { visible: 0, botsHidden: 0 }, options: emptyOptions(), revision: 0 };
      },
    });
    const m = mount(bag.store);
    expect(m.container.querySelectorAll("article.bcm2-row").length).toBe(2);
    const done = m.container.querySelector('.bcm2-seg[data-role="status"] button[data-value="done"]') as HTMLButtonElement;
    act(() => {
      done.click();
    });
    expect(d).toBe(1);
    expect(doneSpecs[0]?.view).toBe("done");
    m.unmount();
  });

  it("按钮数字取自 counts 且显示机器人提示", () => {
    const bag = createFakeStoreBag({ queryFlow: (spec) => makeResult(spec) });
    const m = mount(bag.store);
    const openBtn = m.container.querySelector('.bcm2-seg[data-role="status"] button[data-value="open"] .bcm2-count');
    expect(openBtn?.textContent).toBe("2");
    const mineBtn = m.container.querySelector('.bcm2-seg[data-role="who"] button[data-value="mine"] .bcm2-count');
    expect(mineBtn?.textContent).toBe("2");
    const note = m.container.querySelector(".bcm2-bot-note");
    expect(note?.textContent).toBe("不含机器人 4 条");
    m.unmount();
  });

  it("筛选条子节点顺序：状态→谁→机器人说明→一级", () => {
    const bag = createFakeStoreBag({ queryFlow: (spec) => makeResult(spec) });
    const m = mount(bag.store);
    const filters = m.container.querySelector(".bcm2-flow-filters") as HTMLElement;
    const kids = Array.from(filters.children) as HTMLElement[];
    expect(kids.length).toBe(4);
    expect(kids[0]?.className).toBe("bcm2-seg");
    expect(kids[0]?.getAttribute("data-role")).toBe("status");
    expect(kids[1]?.className).toBe("bcm2-seg");
    expect(kids[1]?.getAttribute("data-role")).toBe("who");
    expect(kids[2]?.className).toBe("bcm2-bot-note");
    expect(kids[3]?.className).toBe("bcm2-chips");
    expect(kids[3]?.getAttribute("data-role")).toBe("primary");
    m.unmount();
  });
});
