// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach, vi, beforeAll, afterAll } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { ApplyResult, FlowResult, ItemRow, Op, SourceState, StagesResult } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

const WRITABLE: SourceState = { kind: "sandbox", root: "", writable: true, sandboxExists: true };
const READONLY: SourceState = { kind: "official-ro", root: "", writable: false, sandboxExists: false };

const options = emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } });

const r1 = itemRow({ recordId: "r1", work: "申报", short: "税", status: "未开始", rhythm: "每周二", stageCount: 2, caseId: "c1", caseName: "甲公司事项", primary: "work", secondary: "乙公司", colorKey: "work", revision: 3 });
const r2 = itemRow({ recordId: "r2", work: "无链", short: "独", status: "未开始", stageCount: 1, caseId: "c1", caseName: "甲公司事项", primary: "work", secondary: "乙公司", colorKey: "work", revision: 3 });
const rOld = itemRow({ recordId: "r0", work: "上次", short: "税", status: "完成", due: "2026-01-01T00:00:00+08:00", caseId: "c1", caseName: "甲公司事项", primary: "work", secondary: "乙公司", colorKey: "work", revision: 3 });

function flowResult(): FlowResult {
  const rows = [r1, r2];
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
    counts: { visible: 2, status: { open: 2, done: 0, all: 2 }, who: { mine: 2, others: 0, all: 2 }, botsHidden: 0 },
    options,
    revision: 3,
  };
}

function stagesFor(recordId: string): StagesResult {
  if (recordId === "r1") {
    return { view: "stages", chainKey: "c1|税", rows: [rOld, r1], options, revision: 3 };
  }
  return { view: "stages", chainKey: "", rows: [], options, revision: 0 };
}

type ApplyMode = "due-then-create" | "ended";

function applyFor(ops: Op[], mode: ApplyMode): (op: Op) => Promise<ApplyResult> {
  return async (op: Op): Promise<ApplyResult> => {
    ops.push(op);
    if (op.kind === "item.completeStage") {
      if (mode === "ended") {
        return { ok: true, revision: 4, changed: [], stage: { ended: true } };
      }
      if (op.next?.due) {
        return { ok: true, revision: 4, changed: [], stage: { ended: false }, created: { recordId: "r-next" } };
      }
      return { ok: false, error: { code: "due_required", field: "next.due" } };
    }
    if (op.kind === "item.uncomplete" || op.kind === "item.delete") {
      return { ok: true, revision: 5, changed: [] };
    }
    return { ok: true, revision: 4, changed: [] };
  };
}

const realMatchMedia = window.matchMedia;
beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return false; },
    }),
  });
});
afterAll(() => {
  if (realMatchMedia) window.matchMedia = realMatchMedia;
});

const roots: Array<{ root: Root; host: HTMLElement }> = [];

afterEach(() => {
  vi.useRealTimers();
  for (const { root, host } of roots.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
  document.querySelectorAll(".bcm2-layer").forEach((el) => el.remove());
});

function mount(mode: ApplyMode = "due-then-create", source: SourceState = WRITABLE): { host: HTMLElement; ops: Op[] } {
  const ops: Op[] = [];
  const bag = createFakeStoreBag({
    source,
    queryFlow: () => flowResult(),
    queryStages: (spec) => stagesFor(spec.recordId),
    applyOp: applyFor(ops, mode),
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push({ root, host });
  act(() => {
    root.render(renderWithServices(bag.store, createFakeClock(), createElement(FlowView)));
  });
  return { host, ops };
}

function abbr(host: HTMLElement, recordId: string): HTMLElement {
  const el = host.querySelector<HTMLElement>(`article[data-record-id="${recordId}"] .bcm2-abbr`);
  if (!el) throw new Error(`abbr ${recordId} not found`);
  return el;
}

function setInput(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** React 19 的 onPointerEnter/Leave 由 pointerover/out + relatedTarget 合成。 */
function firePointer(el: EventTarget, type: "pointerenter" | "pointerleave", related: EventTarget | null = document.body): void {
  const name = type === "pointerenter" ? "pointerover" : "pointerout";
  el.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerId: 1, relatedTarget: related }));
}

describe("flow stages", () => {
  it("r1 简称是可展开按钮，r2 仍是 span", () => {
    const { host } = mount();
    const a1 = abbr(host, "r1");
    const a2 = abbr(host, "r2");
    expect(a1.tagName).toBe("BUTTON");
    expect(a1.getAttribute("aria-expanded")).toBe("false");
    expect(a2.tagName).toBe("SPAN");
  });

  it("圆点 completeStage 因 due_required 弹出下一环节日期并提交", async () => {
    const { host, ops } = mount();
    const dot = host.querySelector<HTMLButtonElement>('article[data-record-id="r1"] button.bcm2-dot');
    expect(dot).not.toBeNull();
    await act(async () => {
      dot!.click();
    });
    const first = ops.filter((o) => o.kind === "item.completeStage");
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ kind: "item.completeStage", ref: { recordId: "r1" }, expectRevision: 3 });
    expect("next" in (first[0] ?? {}) && (first[0] as { next?: unknown }).next != null).toBe(false);
    const form = host.querySelector(".bcm2-nextdue");
    expect(form).not.toBeNull();
    expect(form!.querySelector<HTMLButtonElement>("[data-role=ok]")?.disabled).toBe(true);
    const date = form!.querySelector<HTMLInputElement>('input[type="date"]')!;
    await act(async () => {
      setInput(date, "2026-02-10");
    });
    await act(async () => {
      form!.querySelector<HTMLButtonElement>("[data-role=ok]")!.click();
    });
    const submitted = ops.filter((o): o is Extract<Op, { kind: "item.completeStage" }> => o.kind === "item.completeStage");
    expect(submitted).toHaveLength(2);
    const second = submitted[1]!;
    expect(second.ref).toEqual({ recordId: "r1" });
    expect(second.expectRevision).toBe(3);
    expect(typeof second.next?.due).toBe("string");
    expect(second.next?.due).toBeTruthy();
  });

  it("成功后 toast 含已完成本环节，撤销先 uncomplete 再 delete created", async () => {
    const { host, ops } = mount();
    const dot = host.querySelector<HTMLButtonElement>('article[data-record-id="r1"] button.bcm2-dot')!;
    await act(async () => {
      dot.click();
    });
    const form = host.querySelector(".bcm2-nextdue")!;
    const date = form.querySelector<HTMLInputElement>('input[type="date"]')!;
    await act(async () => {
      setInput(date, "2026-02-10");
    });
    await act(async () => {
      form.querySelector<HTMLButtonElement>("[data-role=ok]")!.click();
    });
    const toast = document.querySelector(".bcm2-toast");
    expect(toast).not.toBeNull();
    expect(toast?.textContent).toContain("已完成本环节");
    const undo = document.querySelector<HTMLButtonElement>(".bcm2-toast-undo");
    expect(undo).not.toBeNull();
    await act(async () => {
      undo!.click();
    });
    await act(async () => {});
    const after = ops.filter((o) => o.kind === "item.uncomplete" || o.kind === "item.delete");
    expect(after.map((o) => o.kind)).toEqual(["item.uncomplete", "item.delete"]);
    expect(after[0]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" } });
    expect(after[1]).toMatchObject({ kind: "item.delete", ref: { recordId: "r-next" }, expectRevision: 5 });
  });

  it("整件结束文案且撤销只发 uncomplete", async () => {
    const { host, ops } = mount("ended");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('article[data-record-id="r1"] button.bcm2-dot')!.click();
    });
    const toast = document.querySelector(".bcm2-toast");
    expect(toast?.textContent).toContain("整件结束");
    await act(async () => {
      document.querySelector<HTMLButtonElement>(".bcm2-toast-undo")!.click();
    });
    await act(async () => {});
    expect(ops.map((o) => o.kind)).toEqual(["item.completeStage", "item.uncomplete"]);
    expect(ops[1]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" } });
  });

  it("悬窗 300ms 后出现，离开宽限 150ms 后关闭", async () => {
    const { host } = mount();
    const btn = abbr(host, "r1") as HTMLButtonElement;
    expect(btn.tagName).toBe("BUTTON");
    vi.useFakeTimers();
    await act(async () => {
      firePointer(btn, "pointerenter");
    });
    await act(async () => {
      vi.advanceTimersByTime(299);
    });
    expect(host.querySelector(".bcm2-chain")).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    const chain = host.querySelector(".bcm2-chain");
    expect(chain).not.toBeNull();
    expect(chain!.querySelector(".bcm2-count")?.textContent).toBe("2 个环节");
    expect(chain!.querySelector('li[data-record-id="r0"]')).not.toBeNull();
    expect(chain!.querySelector('li[data-current="true"][data-record-id="r1"]')).not.toBeNull();
    await act(async () => {
      firePointer(chain!, "pointerenter", btn);
      firePointer(btn, "pointerleave", chain);
      vi.advanceTimersByTime(100);
    });
    expect(host.querySelector(".bcm2-chain")).not.toBeNull();
    await act(async () => {
      firePointer(chain!, "pointerleave", document.body);
      vi.advanceTimersByTime(150);
    });
    expect(host.querySelector(".bcm2-chain")).toBeNull();
  });

  it("只读时圆点 disabled，点击简称仍可打开悬窗", async () => {
    const { host } = mount("due-then-create", READONLY);
    const dot = host.querySelector<HTMLButtonElement>('article[data-record-id="r1"] button.bcm2-dot');
    expect(dot?.disabled).toBe(true);
    const btn = abbr(host, "r1") as HTMLButtonElement;
    expect(btn.tagName).toBe("BUTTON");
    await act(async () => {
      btn.click();
    });
    const chain = host.querySelector(".bcm2-chain");
    expect(chain).not.toBeNull();
    expect(chain!.querySelector(".bcm2-count")?.textContent).toBe("2 个环节");
  });
});
