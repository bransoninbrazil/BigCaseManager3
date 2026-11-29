// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createFakeStoreBag, createFakeClock, emptyOptions, caseRow, itemRow, flowGroup, renderWithServices } from "../../shared/testing";
import type { FlowResult } from "../../../modules/store/contract";
import { FlowView } from "../FlowView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

function mount(node: React.ReactElement): HTMLElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

function writableSource() {
  return { kind: "sandbox" as const, root: "sandbox", writable: true, sandboxExists: true };
}

function readonlySource() {
  return { kind: "official-ro" as const, root: "", writable: false, sandboxExists: false };
}

function flowResult(): FlowResult {
  const c = caseRow({ caseId: "c1", name: "乙公司", primary: "甲公司事项", secondary: "年度税务" });
  const r = itemRow({ recordId: "r1", work: "样例机器人", primary: "甲公司事项", secondary: "年度税务", caseId: "c1", owners: ["张三样例"] });
  return {
    view: "flow",
    rows: [r],
    groups: [flowGroup({ primary: "甲公司事项", secondary: "年度税务", colorKey: "", case: c, rows: [r] })],
    counts: { visible: 1, status: { open: 1, done: 0, all: 1 }, who: { mine: 1, others: 0, all: 1 }, botsHidden: 0 },
    options: emptyOptions({ primaries: ["甲公司事项"], secondaries: ["年度税务"], cases: [c], people: [{ id: "p1", name: "张三样例", aliases: [], bot: false, inactive: false }] }),
    revision: 3,
  };
}

function click(el: Element | null): void {
  act(() => {
    (el as HTMLElement | null)?.click();
  });
}

function typeInto(input: HTMLInputElement | null, value: string): void {
  if (!input) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("新建窗口", () => {
  it("两个新建窗口互斥，草稿保留", () => {
    const bag = createFakeStoreBag({ source: writableSource(), queryFlow: () => flowResult() });
    const clock = createFakeClock();
    const el = mount(renderWithServices(bag.store, clock, <FlowView />));
    const newItem = el.querySelector('button[data-role="new-item"]');
    const newCase = el.querySelector('button[data-role="new-case"]');
    click(newItem);
    expect(newItem?.getAttribute("aria-expanded")).toBe("true");
    const work = el.querySelector<HTMLInputElement>('section.bcm2-form[data-kind="item"][data-mode="new"] [data-field="work"] input');
    if (work) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      act(() => {
        setter?.call(work, "样例机器人");
        work.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    click(newCase);
    expect(newItem?.getAttribute("aria-expanded")).toBe("false");
    expect(newCase?.getAttribute("aria-expanded")).toBe("true");
    expect(el.querySelector('section.bcm2-form[data-kind="item"][data-mode="new"]')).toBeNull();
    click(newItem);
    const work2 = el.querySelector<HTMLInputElement>('section.bcm2-form[data-kind="item"][data-mode="new"] [data-field="work"] input');
    expect(work2?.value).toBe("样例机器人");
  });

  it("新建窗口位于工具条下方、分组列表上方", () => {
    const bag = createFakeStoreBag({ source: writableSource(), queryFlow: () => flowResult() });
    const clock = createFakeClock();
    const el = mount(renderWithServices(bag.store, clock, <FlowView />));
    click(el.querySelector('button[data-role="new-item"]'));
    const flow = el.querySelector(".bcm2-flow");
    const children = Array.from(flow?.children ?? []);
    const toolbarIdx = children.findIndex((c) => c.classList.contains("bcm2-flow-toolbar"));
    const formIdx = children.findIndex((c) => c.classList.contains("bcm2-form"));
    const groupsIdx = children.findIndex((c) => c.classList.contains("bcm2-groups"));
    expect(formIdx).toBeGreaterThan(toolbarIdx);
    expect(formIdx).toBeLessThan(groupsIdx);
  });

  it("只读下新建/编辑入口 disabled", () => {
    const bag = createFakeStoreBag({ source: readonlySource(), queryFlow: () => flowResult() });
    const clock = createFakeClock();
    const el = mount(renderWithServices(bag.store, clock, <FlowView />));
    const newItem = el.querySelector<HTMLButtonElement>('button[data-role="new-item"]');
    const newCase = el.querySelector<HTMLButtonElement>('button[data-role="new-case"]');
    const edit = el.querySelector<HTMLButtonElement>('.bcm2-group-head button[data-role="edit"]');
    expect(newItem?.disabled).toBe(true);
    expect(newCase?.disabled).toBe(true);
    expect(edit?.disabled).toBe(true);
  });

  it("保存成功但日志未记上时提示已保存", async () => {
    const bag = createFakeStoreBag({
      source: writableSource(),
      queryFlow: () => flowResult(),
      applyOp: async () => ({ ok: true, revision: 4, changed: [], warnings: [{ code: "journal_failed" }] }),
    });
    const clock = createFakeClock();
    const el = mount(
      renderWithServices(bag.store, clock, <FlowView />, {
        errorText: (e) => (e.code === "journal_failed" ? "已保存，日志未记上" : e.code),
      }),
    );
    click(el.querySelector('button[data-role="new-item"]'));
    typeInto(el.querySelector<HTMLInputElement>('section.bcm2-form[data-kind="item"][data-mode="new"] [data-field="work"] input'), "样例机器人");
    const save = el.querySelector<HTMLButtonElement>('section.bcm2-form[data-kind="item"][data-mode="new"] button[data-role="submit"]');
    await act(async () => {
      save?.click();
    });
    const toast = document.querySelector(".bcm2-toast");
    expect(toast).not.toBeNull();
    expect(toast?.getAttribute("data-kind")).toBe("done");
    expect(toast?.textContent ?? "").toContain("已保存，日志未记上");
    expect(toast?.textContent ?? "").not.toContain("重试");
    // 只出现一条提示，且「已保存」不叠字
    expect(document.querySelectorAll(".bcm2-toast").length).toBe(1);
    expect(((toast?.textContent ?? "").match(/已保存/g) ?? []).length).toBe(1);
  });
});
