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

describe("行内编辑", () => {
  it("双击行展开事项编辑表单，位于 row-wrap 内 article 之后", () => {
    const bag = createFakeStoreBag({ source: writableSource(), queryFlow: () => flowResult() });
    const clock = createFakeClock();
    const el = mount(renderWithServices(bag.store, clock, <FlowView />));
    const article = el.querySelector('article.bcm2-row[data-record-id="r1"]');
    expect(article).not.toBeNull();
    act(() => {
      article?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    const wrap = el.querySelector('.bcm2-row-wrap');
    const form = wrap?.querySelector('section.bcm2-form[data-kind="item"][data-mode="edit"]');
    expect(form).not.toBeNull();
    const children = Array.from(wrap?.children ?? []);
    const artIdx = children.findIndex((c) => c.tagName === "ARTICLE");
    const formIdx = children.findIndex((c) => c.tagName === "SECTION");
    expect(formIdx).toBeGreaterThan(artIdx);
    expect(article?.getAttribute("aria-expanded")).toBe("true");
  });

  it("组头 edit 展开大事项编辑，位于组头下方", () => {
    const bag = createFakeStoreBag({ source: writableSource(), queryFlow: () => flowResult() });
    const clock = createFakeClock();
    const el = mount(renderWithServices(bag.store, clock, <FlowView />));
    const edit = el.querySelector('.bcm2-group-head button[data-role="edit"]');
    act(() => {
      (edit as HTMLElement | null)?.click();
    });
    const group = el.querySelector('.bcm2-group');
    const form = group?.querySelector('section.bcm2-form[data-kind="case"][data-mode="edit"]');
    expect(form).not.toBeNull();
    const head = group?.querySelector(".bcm2-group-head");
    const children = Array.from(group?.children ?? []);
    const headIdx = children.indexOf(head as Element);
    const formIdx = children.indexOf(form as Element);
    expect(formIdx).toBeGreaterThan(headIdx);
  });
});
