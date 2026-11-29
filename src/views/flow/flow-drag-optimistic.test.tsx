// @vitest-environment jsdom
// 0.1.0 覆盖表 23.1-7（拖放无乐观更新）证据：真 optimisticMove，不 mock。落下即在新组显示；写失败回滚原组 + 错误提示。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import type { ApplyResult, FlowResult, Op } from "../../modules/store/contract";
import { cleanup, show } from "../shared/dom-test";
import { caseRow, createFakeClock, createFakeStoreBag, emptyOptions, flowGroup, itemRow, renderWithServices } from "../shared/testing";
import { FlowView } from "./FlowView";

afterEach(cleanup);
const c1 = caseRow({ caseId: "c1", name: "甲公司事项", primary: "work", secondary: "乙公司" });
const c2 = caseRow({ caseId: "c2", name: "乙公司事项", primary: "work", secondary: "乙公司" });
const r1 = itemRow({ recordId: "r1", work: "申报", caseId: "c1", status: "未开始" });
const r2 = itemRow({ recordId: "r2", work: "年审", caseId: "c2", status: "未开始" });
function flow(): FlowResult {
  const g1 = flowGroup({ primary: "work", secondary: "乙公司", colorKey: "work", case: c1, rows: [r1] });
  const g2 = flowGroup({ primary: "work", secondary: "乙公司", colorKey: "work", case: c2, rows: [r2] });
  return { view: "flow", groups: [g1, g2], rows: [r1, r2], revision: 3, counts: { visible: 2, status: { open: 2, done: 0, all: 2 }, who: { mine: 2, others: 0, all: 2 }, botsHidden: 0 }, options: emptyOptions({ cases: [c1, c2] }) };
}
function dnd(start: HTMLElement, over: HTMLElement, id: string): void {
  const dt = { types: ["text/bcm2-item"], effectAllowed: "move", setData() {}, getData: (t: string) => (t === "text/bcm2-item" ? id : "") };
  for (const [el, name] of [[start, "dragstart"], [over, "dragover"], [over, "drop"]] as const) {
    const ev = new Event(name, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "dataTransfer", { value: dt });
    el.dispatchEvent(ev);
  }
}
const groupOf = (h: HTMLElement, id: string): string | null =>
  h.querySelector(`article.bcm2-row[data-record-id="${id}"]`)?.closest("section.bcm2-group")?.getAttribute("data-case-id") ?? null;

describe("拖放乐观更新与失败回滚（23.1-7 / 23.1-16 列表侧）", () => {
  it("落下即显示到新大事项；写失败回到原组并提示错误", async () => {
    let settle!: (r: ApplyResult) => void;
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryFlow: () => flow(),
      applyOp: (_op: Op) => new Promise<ApplyResult>((r) => { settle = r; }),
    });
    const h = show(renderWithServices(bag.store, createFakeClock(), createElement(FlowView)));
    expect(groupOf(h, "r1")).toBe("c1");
    const handle = h.querySelector<HTMLElement>('article.bcm2-row[data-record-id="r1"] button[data-role="drag"]');
    const target = h.querySelector<HTMLElement>('section.bcm2-group[data-case-id="c2"]');
    if (!handle || !target) throw new Error("dom");
    act(() => dnd(handle, target, "r1"));
    expect(groupOf(h, "r1")).toBe("c2");
    await act(async () => { settle({ ok: false, error: { code: "io_failed" } }); });
    expect(groupOf(h, "r1")).toBe("c1");
    expect(document.querySelector('.bcm2-toast[data-kind="error"], .bcm2-toast')?.textContent ?? "").toContain("io_failed");
  });
});
