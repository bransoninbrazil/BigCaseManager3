// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { ApplyResult, DoneResult, DoneRow, Op } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";
const WRITABLE = { kind: "sandbox", root: "", writable: true, sandboxExists: true } as const;
function doneRow(p: { recordId: string; work: string; temp?: boolean; undoable?: boolean }): DoneRow {
  return { ...itemRow({ recordId: p.recordId, work: p.work, status: "完成" }), doneAt: null, temp: p.temp ?? false, undoable: p.undoable ?? true };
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
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}
function makeResult(): DoneResult {
  const a = doneRow({ recordId: "a", work: "甲" });
  const b = doneRow({ recordId: "b", work: "乙", temp: true });
  const c = doneRow({ recordId: "c", work: "丙", undoable: false });
  const d = doneRow({ recordId: "d", work: "丁" });
  return {
    days: [
      { day: "2026-01-06", rows: [a] },
      { day: "2026-01-05", rows: [b, c] },
      { day: "", rows: [d] },
    ],
    rows: [a, b, c, d],
    counts: { visible: 4, botsHidden: 0 },
    options: emptyOptions(),
    revision: 3,
    view: "done",
  };
}
function switchTo(container: HTMLElement, value: string): void {
  act(() => {
    (container.querySelector(`.bcm2-seg[data-role="status"] button[data-value="${value}"]`) as HTMLButtonElement).click();
  });
}
describe("FlowView 已完成视图", () => {
  it("按完成日分组并显示计数与未知标题", () => {
    const bag = createFakeStoreBag({ source: WRITABLE, queryDone: () => makeResult() });
    const { container, unmount } = mount(bag.store);
    switchTo(container, "done");
    const groups = container.querySelector(".bcm2-groups");
    expect(groups?.getAttribute("data-group-by")).toBe("done-on");
    const sections = Array.from(container.querySelectorAll("section.bcm2-group"));
    expect(sections.map((s) => s.getAttribute("data-day"))).toEqual(["2026-01-06", "2026-01-05", ""]);
    expect(sections[2]?.querySelector("h3.bcm2-group-name")?.textContent).toContain("完成日未知");
    expect(sections.map((s) => s.querySelector(".bcm2-count")?.textContent)).toEqual(["1", "2", "1"]);
    unmount();
  });
  it("临时追加行显示临标记", () => {
    const bag = createFakeStoreBag({ source: WRITABLE, queryDone: () => makeResult() });
    const { container, unmount } = mount(bag.store);
    switchTo(container, "done");
    const bRow = container.querySelector('article.bcm2-row[data-record-id="b"]');
    expect(bRow?.querySelector("i.bcm2-temp")?.textContent).toBe("临");
    const aRow = container.querySelector('article.bcm2-row[data-record-id="a"]');
    expect(aRow?.querySelector("i.bcm2-temp")).toBeNull();
    unmount();
  });
  it("不可撤销行圆点禁用，可撤销行点击发出 item.uncomplete", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryDone: () => makeResult(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const { container, unmount } = mount(bag.store);
    switchTo(container, "done");
    const cDot = container.querySelector('article.bcm2-row[data-record-id="c"] button.bcm2-dot') as HTMLButtonElement;
    expect(cDot.disabled).toBe(true);
    const aDot = container.querySelector('article.bcm2-row[data-record-id="a"] button.bcm2-dot') as HTMLButtonElement;
    await act(async () => {
      aDot.click();
    });
    expect(ops).toEqual([{ kind: "item.uncomplete", ref: { recordId: "a" }, expectRevision: 3 }]);
    unmount();
  });
  it("切回未完成后无分组标记", () => {
    const bag = createFakeStoreBag({ source: WRITABLE, queryDone: () => makeResult() });
    const { container, unmount } = mount(bag.store);
    switchTo(container, "done");
    switchTo(container, "open");
    const groups = container.querySelector(".bcm2-groups");
    expect(groups?.hasAttribute("data-group-by")).toBe(false);
    unmount();
  });
});
