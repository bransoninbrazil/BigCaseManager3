// @vitest-environment jsdom
// 不用 act：按真实浏览器的调度跑（React 自己排渲染与 effect），写入失败立刻返回时也要把焦点留在原格。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { ApplyResult, Op } from "../../modules/store/contract";
import { createFakeClock, renderWithServices } from "../shared/testing";
import { createPagePrefs, DEFAULT_EXCEL_PREFS } from "../shared/page-prefs";
import { createExcelStore, excelResult, excelRow } from "./excel-testing";
import { ExcelView } from "./ExcelView";

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(async () => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = "";
});
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 5));
};
const R1 = excelRow({ recordId: "r1", work: "收资料" });
const R2 = excelRow({ recordId: "r2", work: "出报告" });
async function mount(reply: (op: Op) => ApplyResult): Promise<HTMLElement> {
  const bag = createExcelStore({ writable: true, query: () => excelResult([R1, R2]), applyOp: async (op) => reply(op) });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(renderWithServices(bag.store, createFakeClock(), createElement(ExcelView, { prefs: createPagePrefs("excel", DEFAULT_EXCEL_PREFS) })));
  await settle();
  return host;
}
const get = (h: ParentNode, sel: string): HTMLElement => {
  const el = h.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(sel);
  return el;
};
const cell = (h: HTMLElement, id: string, col: string): HTMLElement => get(h, `tr.bcm2-xl-row[data-record-id="${id}"] td.bcm2-xl-cell[data-col="${col}"]`);
function typeIn(el: HTMLInputElement | HTMLTextAreaElement, v: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
async function editAndLeave(h: HTMLElement, id: string, col: string, v: string, key: "Tab" | "Enter"): Promise<void> {
  cell(h, id, col).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  await settle();
  const input = get(cell(h, id, col), ".bcm2-xl-input") as HTMLInputElement;
  expect(document.activeElement).toBe(input);
  typeIn(input, v);
  await settle();
  input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  await settle();
}

describe("Excel 写入失败焦点（真实调度，设计师 0.0.7 实测问题）", () => {
  it("Tab 离开、写入立即失败：焦点是原格 td，且没有别的格在编辑", async () => {
    const h = await mount(() => ({ ok: false, error: { code: "io_failed" } }));
    await editAndLeave(h, "r1", "work", "收资料补", "Tab");
    const td = cell(h, "r1", "work");
    expect(td.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(td);
    expect(h.querySelector(".bcm2-xl-input")).toBeNull();
    expect(get(h, 'tr.bcm2-xl-row[data-record-id="r1"]').getAttribute("data-state")).toBe("failed");
  });
  it("备注 Tab 到下拉格（负责人）、写入立即失败：焦点是原格 td，下拉未打开", async () => {
    const h = await mount(() => ({ ok: false, error: { code: "io_failed" } }));
    await editAndLeave(h, "r1", "note", "补一句", "Tab");
    expect(document.activeElement).toBe(cell(h, "r1", "note"));
    expect(document.querySelector(".bcm2-xl-pop")).toBeNull();
  });
  it("Enter 下移、写入立即失败：焦点是原格 td，下一行同列未进入编辑", async () => {
    const h = await mount(() => ({ ok: false, error: { code: "io_failed" } }));
    await editAndLeave(h, "r1", "rhythm", "每周二", "Enter");
    expect(document.activeElement).toBe(cell(h, "r1", "rhythm"));
    expect(h.querySelector(".bcm2-xl-input")).toBeNull();
  });
  it("Enter 下移、格上校验错（field 错）：焦点也是原格 td", async () => {
    const h = await mount(() => ({ ok: false, error: { code: "due_required" } }));
    await editAndLeave(h, "r1", "rhythm", "每周二", "Enter");
    expect(document.activeElement).toBe(cell(h, "r1", "rhythm"));
  });
  it("写入成功：照常到下一格编辑", async () => {
    const h = await mount(() => ({ ok: true, revision: 2, changed: [] }));
    await editAndLeave(h, "r1", "rhythm", "每周二", "Enter");
    expect(document.activeElement).toBe(get(cell(h, "r2", "rhythm"), ".bcm2-xl-input"));
  });
});
