// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { FlowResult, ApplyResult } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

const WRITABLE = { kind: "sandbox", root: "", writable: true, sandboxExists: true } as const;

function result(): FlowResult {
  const rows = [
    itemRow({ recordId: "r1", short: "甲", work: "甲公司事项", rhythm: "每周", due: null, status: "未开始", owners: ["张三样例"], kind: "未完事项", primary: "work", colorKey: "work", caseId: "c1", caseName: "甲公司事项", revision: 3 }),
  ];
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
      visible: 1,
      status: { open: 1, done: 0, all: 1 },
      who: { mine: 1, others: 0, all: 1 },
      botsHidden: 0,
    },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } }),
    revision: 3,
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

afterEach(() => {
  vi.useRealTimers();
});

describe("FlowView 提示条", () => {
  it("完成成功后提示条 2800ms 进入 leaving，3000ms 消失", async () => {
    vi.useFakeTimers();
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => result(),
      applyOp: async () => ({ ok: true, revision: 4, changed: [] } as ApplyResult),
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    const toast = document.querySelector(".bcm2-toast") as HTMLElement;
    expect(toast).not.toBeNull();
    expect(toast.getAttribute("data-state")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2799);
    });
    expect(document.querySelector(".bcm2-toast")).not.toBeNull();
    expect((document.querySelector(".bcm2-toast") as HTMLElement).getAttribute("data-state")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    const leaving = document.querySelector(".bcm2-toast") as HTMLElement;
    expect(leaving).not.toBeNull();
    expect(leaving.getAttribute("data-state")).toBe("leaving");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelector(".bcm2-toast")).toBeNull();
    m.unmount();
  });

  it("点撤销立刻进入 leaving 且 apply 已发出", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => result(),
      applyOp: async (op) => {
        calls.push(op.kind);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    const undo = document.querySelector(".bcm2-toast-undo") as HTMLButtonElement;
    expect(undo).not.toBeNull();
    await act(async () => {
      undo.click();
    });
    expect(calls).toEqual(["item.completeStage", "item.uncomplete"]);
    const leaving = document.querySelector(".bcm2-toast") as HTMLElement;
    expect(leaving).not.toBeNull();
    expect(leaving.getAttribute("data-state")).toBe("leaving");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelector(".bcm2-toast")).toBeNull();
    m.unmount();
  });

  it("journal_failed 走注入文案且不当失败", async () => {
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => result(),
      applyOp: async () => ({
        ok: true,
        revision: 4,
        changed: [],
        warnings: [{ code: "journal_failed" }],
      } as ApplyResult),
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        renderWithServices(bag.store, createFakeClock(), createElement(FlowView), {
          errorText: (e) => (e.code === "journal_failed" ? "已保存，日志未记上" : e.code),
        }),
      );
    });
    await act(async () => {
      (container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    const toast = document.querySelector(".bcm2-toast") as HTMLElement;
    expect(toast).not.toBeNull();
    expect(toast.getAttribute("data-kind")).toBe("done");
    expect(toast.textContent).toContain("已保存，日志未记上");
    expect(container.querySelector(".bcm2-retry")).toBeNull();
    act(() => root.unmount());
    container.remove();
    const layer = document.querySelector(".bcm2-layer");
    if (layer && layer.isConnected) layer.remove();
  });

  it("follow_case 走注入文案且不当失败", async () => {
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => result(),
      applyOp: async () => ({
        ok: true,
        revision: 4,
        changed: [],
        notices: [{ code: "follow_case" }],
      } as ApplyResult),
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        renderWithServices(bag.store, createFakeClock(), createElement(FlowView), {
          errorText: (e) => (e.code === "follow_case" ? "已跟随事项" : e.code),
        }),
      );
    });
    await act(async () => {
      (container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    const toast = document.querySelector(".bcm2-toast") as HTMLElement;
    expect(toast).not.toBeNull();
    expect(toast.getAttribute("data-kind")).toBe("done");
    expect(toast.textContent).toContain("已跟随事项");
    expect(container.querySelector(".bcm2-retry")).toBeNull();
    act(() => root.unmount());
    container.remove();
    const layer = document.querySelector(".bcm2-layer");
    if (layer && layer.isConnected) layer.remove();
  });
});

describe("测试辅助 layer（审合补）", () => {
  it("renderWithServices 自建的 .bcm2-layer 在卸载后移除", () => {
    const before = document.querySelectorAll(".bcm2-layer").length;
    const bag = createFakeStoreBag({ source: WRITABLE, queryFlow: () => result() });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(renderWithServices(bag.store, createFakeClock(), createElement(FlowView)));
    });
    expect(document.querySelectorAll(".bcm2-layer").length).toBe(before + 1);
    act(() => root.unmount());
    container.remove();
    expect(document.querySelectorAll(".bcm2-layer").length).toBe(before);
  });
});
