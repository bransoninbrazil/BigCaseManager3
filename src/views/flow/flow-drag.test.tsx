// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach, vi } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { FlowResult, Op, ApplyResult, Store } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

vi.mock("../../modules/store/contract", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../modules/store/contract")>();
  return {
    ...actual,
    optimisticReorder: (base: FlowResult, _caseId: string, _beforeCaseId: string | null) => base,
    optimisticMove: (base: FlowResult) => base,
  };
});

const c1 = caseRow({ caseId: "c1", name: "甲公司事项", primary: "work", secondary: "乙公司" });
const c2 = caseRow({ caseId: "c2", name: "乙公司事项", primary: "work", secondary: "乙公司" });
const g1 = flowGroup({ primary: "work", secondary: "乙公司", colorKey: "work", case: c1, rows: [itemRow({ recordId: "r1", work: "申报", caseId: "c1", status: "未开始" })] });
const g2 = flowGroup({ primary: "work", secondary: "乙公司", colorKey: "work", case: c2, rows: [itemRow({ recordId: "r2", work: "年审", caseId: "c2", status: "未开始" })] });

function makeFlow(): FlowResult {
  return {
    view: "flow",
    groups: [g1, g2],
    rows: [g1.rows[0]!, g2.rows[0]!],
    revision: 3,
    counts: { visible: 2, status: { open: 2, done: 0, all: 2 }, who: { mine: 2, others: 0, all: 2 }, botsHidden: 0 },
    options: emptyOptions({ cases: [c1, c2] }),
  };
}

const writableSource = { kind: "sandbox" as const, root: "", writable: true, sandboxExists: true };
const readonlySource = { kind: "official-ro" as const, root: "", writable: false, sandboxExists: false };

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (root) {
    act(() => { root!.unmount(); });
    root = null;
  }
  if (host) {
    host.remove();
    host = null;
  }
  document.querySelectorAll(".bcm2-layer").forEach((n) => n.remove());
});

function mount(ops: Op[], source: typeof writableSource | typeof readonlySource = writableSource): HTMLElement {
  const bag = createFakeStoreBag({
    source,
    queryFlow: () => makeFlow(),
    applyOp: async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      const res: ApplyResult = { ok: true, revision: 4, changed: [] };
      if (op.kind === "item.move") {
        return { ...res, previous: { primary: "work", secondary: "乙公司", caseId: "c1", due: null } };
      }
      return res;
    },
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const el = renderWithServices(bag.store, createFakeClock(), createElement(FlowView));
  act(() => { root!.render(el); });
  return host;
}

function dnd(start: HTMLElement, over: HTMLElement, type: "text/bcm2-case" | "text/bcm2-item", id: string): void {
  const dt = {
    types: [type],
    effectAllowed: "move",
    setData(_t: string, _v: string) { /* store */ },
    getData(t: string) { return t === type ? id : ""; },
  };
  const fire = (target: HTMLElement, name: string): void => {
    const ev = new Event(name, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "dataTransfer", { value: dt });
    target.dispatchEvent(ev);
  };
  fire(start, "dragstart");
  fire(over, "dragover");
  fire(over, "drop");
}

function groupEl(container: HTMLElement, caseId: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`section.bcm2-group[data-case-id="${caseId}"]`);
  if (!el) throw new Error(`group ${caseId} not found`);
  return el;
}

function roleBtn(scope: HTMLElement, role: string): HTMLButtonElement {
  const el = scope.querySelector<HTMLButtonElement>(`button[data-role="${role}"]`);
  if (!el) throw new Error(`button ${role} not found`);
  return el;
}

describe("flow drag", () => {
  it("move-down on c1 emits case.reorder", async () => {
    const ops: Op[] = [];
    const container = mount(ops);
    const btn = roleBtn(groupEl(container, "c1"), "move-down");
    await act(async () => { btn.click(); });
    expect(ops).toContainEqual({ kind: "case.reorder", caseId: "c1", beforeCaseId: null, seed: ["c1", "c2"], expectRevision: 3 });
  });

  it("move-up on c2 emits case.reorder", async () => {
    const ops: Op[] = [];
    const container = mount(ops);
    const btn = roleBtn(groupEl(container, "c2"), "move-up");
    await act(async () => { btn.click(); });
    expect(ops).toContainEqual({ kind: "case.reorder", caseId: "c2", beforeCaseId: "c1", seed: ["c1", "c2"], expectRevision: 3 });
  });

  it("ArrowDown on c1 drag handle emits case.reorder", async () => {
    const ops: Op[] = [];
    const container = mount(ops);
    const btn = roleBtn(groupEl(container, "c1"), "drag");
    await act(async () => {
      btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    expect(ops).toContainEqual({ kind: "case.reorder", caseId: "c1", beforeCaseId: null, seed: ["c1", "c2"], expectRevision: 3 });
  });

  it("drop r1 onto c2 emits item.move and undo restores", async () => {
    const ops: Op[] = [];
    const container = mount(ops);
    const row = container.querySelector<HTMLElement>('article.bcm2-row[data-record-id="r1"]');
    if (!row) throw new Error("row r1 not found");
    const handle = row.querySelector<HTMLElement>('.bcm2-actions button[data-role="drag"][aria-label="拖动排序"]');
    if (!handle) throw new Error("row drag handle not found");
    const target = groupEl(container, "c2");
    await act(async () => { dnd(handle, target, "text/bcm2-item", "r1"); });
    expect(ops).toContainEqual({ kind: "item.move", ref: { recordId: "r1" }, to: { caseId: "c2", primary: "work", secondary: "乙公司" }, expectRevision: 3 });
    const undo = document.querySelector<HTMLElement>(".bcm2-toast-undo");
    if (!undo) throw new Error("undo toast not found");
    await act(async () => { undo.click(); });
    const moves = ops.filter((o): o is Extract<Op, { kind: "item.move" }> => o.kind === "item.move");
    expect(moves.length).toBeGreaterThanOrEqual(2);
    const last = moves[moves.length - 1]!;
    expect(last.to.caseId).toBe("c1");
    expect(last.due).toBeNull();
  });

  it("row menu shows move-up disabled and move-down enabled", async () => {
    const ops: Op[] = [];
    const container = mount(ops);
    const row = container.querySelector<HTMLElement>('article.bcm2-row[data-record-id="r1"]');
    if (!row) throw new Error("row r1 not found");
    const more = row.querySelector<HTMLButtonElement>('button[data-role="more"]');
    if (!more) throw new Error("more button not found");
    await act(async () => { more.click(); });
    const up = container.querySelector<HTMLButtonElement>('.bcm2-menu button.bcm2-menu-item[data-role="move-up"]');
    const down = container.querySelector<HTMLButtonElement>('.bcm2-menu button.bcm2-menu-item[data-role="move-down"]');
    if (!up || !down) throw new Error("menu move items not found");
    expect(up.textContent).toBe("上移");
    expect(down.textContent).toBe("下移");
    expect(up.disabled).toBe(true);
    expect(down.disabled).toBe(false);
    await act(async () => { down.click(); });
    expect(ops).toContainEqual({ kind: "case.reorder", caseId: "c1", beforeCaseId: null, seed: ["c1", "c2"], expectRevision: 3 });
  });

  it("readonly source disables drag and move controls", () => {
    const ops: Op[] = [];
    const container = mount(ops, readonlySource);
    const g = groupEl(container, "c1");
    expect(roleBtn(g, "drag").disabled).toBe(true);
    expect(roleBtn(g, "move-up").disabled).toBe(true);
    expect(roleBtn(g, "move-down").disabled).toBe(true);
    const row = container.querySelector<HTMLElement>('article.bcm2-row[data-record-id="r1"]');
    if (!row) throw new Error("row r1 not found");
    const handle = row.querySelector<HTMLButtonElement>('.bcm2-actions button[data-role="drag"]');
    if (handle) {
      expect(handle.disabled).toBe(true);
    }
  });
});

describe("group drag handle guard", () => {
  const realMatchMedia = window.matchMedia;
  function stubMedia(matching: readonly string[]): void {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: matching.includes(query),
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() { return false; },
      }),
    });
  }
  afterEach(() => {
    Object.defineProperty(window, "matchMedia", { writable: true, configurable: true, value: realMatchMedia });
  });
  function headHandle(container: HTMLElement, caseId: string): HTMLButtonElement | null {
    return groupEl(container, caseId).querySelector<HTMLButtonElement>('header.bcm2-group-head button[data-role="drag"]');
  }

  it("narrow (<640) hides group drag handle, keeps move buttons", () => {
    stubMedia(["(max-width: 639px)"]);
    const c = mount([]);
    expect(headHandle(c, "c1")).toBeNull();
    expect(headHandle(c, "c2")).toBeNull();
    expect(roleBtn(groupEl(c, "c1"), "move-down").disabled).toBe(false);
    expect(roleBtn(groupEl(c, "c2"), "move-up").disabled).toBe(false);
    expect(c.querySelector('article.bcm2-row[data-record-id="r1"] button[data-role="drag"]')).toBeNull();
  });

  it("touch (hover: none) hides group drag handle", () => {
    stubMedia(["(hover: none)"]);
    const c = mount([]);
    expect(headHandle(c, "c1")).toBeNull();
    expect(roleBtn(groupEl(c, "c1"), "move-down").disabled).toBe(false);
  });

  it("wide screen keeps group drag handle", () => {
    stubMedia([]);
    const c = mount([]);
    const h = headHandle(c, "c1");
    expect(h).not.toBeNull();
    expect(h!.getAttribute("aria-label")).toBe("拖动排序");
    expect(h!.disabled).toBe(false);
  });

  it("wide readonly keeps group drag handle disabled", () => {
    stubMedia([]);
    const c = mount([], readonlySource);
    const h = headHandle(c, "c1");
    expect(h).not.toBeNull();
    expect(h!.disabled).toBe(true);
  });
});
