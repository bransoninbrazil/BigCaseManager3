// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApplyResult, Op } from "../../modules/store/contract";
import { cleanup, flush, q, show, type } from "../shared/dom-test";
import { createFakeClock, renderWithServices } from "../shared/testing";
import { createPagePrefs, DEFAULT_EXCEL_PREFS } from "../shared/page-prefs";
import { createExcelStore, excelResult, excelRow } from "./excel-testing";
import { ExcelView } from "./ExcelView";

afterEach(cleanup);
const R1 = excelRow({ recordId: "r1", work: "收资料" });
const R2 = excelRow({ recordId: "r2", work: "出报告" });
function mount(reply: (op: Op) => ApplyResult) {
  const bag = createExcelStore({ writable: true, query: () => excelResult([R1, R2]), applyOp: async (op) => reply(op) });
  const h = show(renderWithServices(bag.store, createFakeClock(), createElement(ExcelView, { prefs: createPagePrefs("excel", DEFAULT_EXCEL_PREFS) })));
  return h;
}
const dbl = (el: Element): void => { act(() => { el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); }); };
const press = (el: Element, init: KeyboardEventInit): void => { act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); }); };
const cell = (h: HTMLElement, id: string, col: string): HTMLElement => q(q(h, `tr.bcm2-xl-row[data-record-id="${id}"]`), `td.bcm2-xl-cell[data-col="${col}"]`);

describe("Excel 写入失败焦点（单 21）", () => {
  it("Tab 提交失败 → 焦点回原格，不留在下一格编辑；行标「失败」+「重试」", async () => {
    const h = mount(() => ({ ok: false, error: { code: "io_failed" } }));
    const work = cell(h, "r1", "work");
    dbl(work);
    type(q(work, "input.bcm2-xl-input") as HTMLInputElement, "收资料补");
    press(q(work, "input.bcm2-xl-input"), { key: "Tab" });
    await flush();
    await flush();
    expect(document.activeElement).toBe(cell(h, "r1", "work"));
    expect(h.querySelector("input.bcm2-xl-input")).toBeNull();
    const tr = q(h, 'tr.bcm2-xl-row[data-record-id="r1"]');
    expect(tr.getAttribute("data-state")).toBe("failed");
    expect(q(tr, '.bcm2-xl-state[data-state="failed"]').textContent).toBe("失败");
    expect(q(tr, "button.bcm2-xl-retry").textContent).toBe("重试");
  });
  it("Enter 提交失败（格上校验错）→ 焦点也回原格，不跳下一行", async () => {
    const h = mount(() => ({ ok: false, error: { code: "due_required" } }));
    const rhythm = cell(h, "r1", "rhythm");
    dbl(rhythm);
    type(q(rhythm, "input.bcm2-xl-input") as HTMLInputElement, "每周二");
    press(q(rhythm, "input.bcm2-xl-input"), { key: "Enter" });
    await flush();
    await flush();
    expect(document.activeElement).toBe(cell(h, "r1", "rhythm"));
    expect(cell(h, "r2", "rhythm").querySelector("input.bcm2-xl-input")).toBeNull();
  });
  it("写入成功 → 照常离开原格（不被拉回）", async () => {
    const h = mount(() => ({ ok: true, revision: 2, changed: [] }));
    const work = cell(h, "r1", "work");
    dbl(work);
    type(q(work, "input.bcm2-xl-input") as HTMLInputElement, "收资料补");
    press(q(work, "input.bcm2-xl-input"), { key: "Tab" });
    await flush();
    await flush();
    expect(document.activeElement).not.toBe(cell(h, "r1", "work"));
    expect(q(h, 'tr.bcm2-xl-row[data-record-id="r1"]').getAttribute("data-state")).toBeNull();
  });
});
