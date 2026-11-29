// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { FlowResult, Op, ApplyResult, Store } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

const writableSource = { kind: "sandbox", root: "", writable: true, sandboxExists: true } as const;
const readonlySource = { kind: "official-ro", root: "", writable: false, sandboxExists: false } as const;

function makeResult(): FlowResult {
  const r1 = itemRow({ recordId: "r1", work: "甲公司事项", status: "未开始", urgent: false, caseId: "c1", caseName: "甲公司事项", revision: 3 });
  const r2 = itemRow({ recordId: "r2", work: "年度税务", status: "未开始", urgent: true, needsSecondary: true, caseId: "c1", caseName: "甲公司事项", revision: 3 });
  const rows = [r1, r2];
  const groups = [
    flowGroup({
      primary: "work",
      secondary: "乙公司",
      colorKey: "work",
      case: caseRow({ caseId: "c1", name: "甲公司事项", primary: "work", secondary: "乙公司" }),
      rows,
    }),
  ];
  return {
    view: "flow",
    rows,
    groups,
    counts: { visible: 2, status: { open: 2, done: 0, all: 2 }, who: { mine: 2, others: 0, all: 2 }, botsHidden: 0 },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } }),
    revision: 3,
  };
}

function makeBag(source: typeof writableSource | typeof readonlySource): { store: Store; ops: Op[] } {
  const ops: Op[] = [];
  const result = makeResult();
  const bag = createFakeStoreBag({
    source,
    queryFlow: () => result,
    applyOp: async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      if (op.kind === "item.setWhole" && op.status === "完成") {
        return { ok: true, revision: 4, changed: [], affected: ["r1", "x2"] } as ApplyResult;
      }
      return { ok: true, revision: 4, changed: [] } as ApplyResult;
    },
  });
  return { store: bag.store, ops };
}

const mounted: Array<() => void> = [];
afterEach(() => {
  while (mounted.length > 0) mounted.pop()!();
});

function mount(store: Store): { container: HTMLElement; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(renderWithServices(store, createFakeClock(), createElement(FlowView)));
  });
  let done = false;
  const unmount = (): void => {
    if (done) return;
    done = true;
    act(() => root.unmount());
    container.remove();
    document.querySelectorAll(".bcm2-layer").forEach((l) => l.remove());
  };
  mounted.push(unmount);
  return { container, unmount };
}

async function openMenu(container: HTMLElement): Promise<void> {
  await act(async () => {
    (container.querySelector('article.bcm2-row[data-record-id="r1"] button[data-role="more"]') as HTMLButtonElement).click();
  });
}

describe("flow row menu", () => {
  it("renders urgent and needs-secondary marks only on r2", () => {
    const { store } = makeBag(writableSource);
    const { container } = mount(store);
    const r1 = container.querySelector('article.bcm2-row[data-record-id="r1"]') as HTMLElement;
    const r2 = container.querySelector('article.bcm2-row[data-record-id="r2"]') as HTMLElement;
    expect(r2.getAttribute("data-urgent")).toBe("true");
    expect(r2.getAttribute("data-need-sec")).toBe("true");
    expect(r2.querySelector(".bcm2-row-name i.bcm2-urgent")?.textContent).toBe("急");
    expect(r2.querySelector(".bcm2-row-name span.bcm2-need-sec")?.textContent).toBe("待补二级");
    expect(r1.getAttribute("data-urgent")).toBeNull();
    expect(r1.getAttribute("data-need-sec")).toBeNull();
    expect(r1.querySelector(".bcm2-urgent")).toBeNull();
    expect(r1.querySelector(".bcm2-need-sec")).toBeNull();
  });

  it("opens menu with five items", async () => {
    const { store } = makeBag(writableSource);
    const { container } = mount(store);
    await openMenu(container);
    const menu = container.querySelector(".bcm2-row-wrap .bcm2-menu");
    expect(menu).not.toBeNull();
    const roles = Array.from(menu!.querySelectorAll("button")).map((b) => b.getAttribute("data-role"));
    expect(roles).toEqual(["move-up", "move-down", "urgent", "defer", "archive", "complete", "cancel"]);
    expect((menu!.querySelector("[data-role=urgent]") as HTMLButtonElement).textContent).toBe("标为急");
    expect((menu!.querySelector("[data-role=cancel]") as HTMLButtonElement).getAttribute("data-danger")).toBe("true");
  });

  it("marks urgent via item.update", async () => {
    const { store, ops } = makeBag(writableSource);
    const { container } = mount(store);
    await openMenu(container);
    await act(async () => {
      (container.querySelector('.bcm2-row-wrap .bcm2-menu [data-role=urgent]') as HTMLButtonElement).click();
    });
    expect(ops).toContainEqual({ kind: "item.update", ref: { recordId: "r1" }, patch: { urgent: true }, expectRevision: 3 });
  });

  it("defers via item.postpone", async () => {
    const { store, ops } = makeBag(writableSource);
    const { container } = mount(store);
    await openMenu(container);
    await act(async () => {
      (container.querySelector('.bcm2-row-wrap .bcm2-menu [data-role=defer]') as HTMLButtonElement).click();
    });
    const defer = container.querySelector(".bcm2-defer");
    expect(defer).not.toBeNull();
    expect((defer!.querySelector('button[data-role="ok"]') as HTMLButtonElement).disabled).toBe(true);
    const input = defer!.querySelector('input[type="date"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "2026-02-01");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      (defer!.querySelector('button[data-role="ok"]') as HTMLButtonElement).click();
    });
    const postpone = ops.find((o) => o.kind === "item.postpone");
    expect(postpone).toBeDefined();
    expect(postpone).toMatchObject({ kind: "item.postpone", ref: { recordId: "r1" }, expectRevision: 3 });
    expect(typeof (postpone as { due: unknown }).due).toBe("string");
    expect(container.querySelector(".bcm2-defer")).toBeNull();
  });

  it("archives via item.archive and undo unarchives", async () => {
    const { store, ops } = makeBag(writableSource);
    const { container } = mount(store);
    await openMenu(container);
    await act(async () => {
      (container.querySelector('.bcm2-row-wrap .bcm2-menu [data-role=archive]') as HTMLButtonElement).click();
    });
    expect(ops).toContainEqual({ kind: "item.archive", ref: { recordId: "r1" }, expectRevision: 3 });
    const undo = document.querySelector(".bcm2-toast-undo") as HTMLButtonElement;
    expect(undo).not.toBeNull();
    await act(async () => {
      undo.click();
    });
    expect(ops).toContainEqual({ kind: "item.unarchive", ref: { recordId: "r1" }, expectRevision: 3 });
  });

  it("completes whole via item.setWhole and undo uncompletes", async () => {
    const { store, ops } = makeBag(writableSource);
    const { container } = mount(store);
    await openMenu(container);
    await act(async () => {
      (container.querySelector('.bcm2-row-wrap .bcm2-menu [data-role=complete]') as HTMLButtonElement).click();
    });
    expect(ops).toContainEqual({ kind: "item.setWhole", ref: { recordId: "r1" }, status: "完成", expectRevision: 3 });
    const undo = document.querySelector(".bcm2-toast-undo") as HTMLButtonElement;
    expect(undo).not.toBeNull();
    await act(async () => {
      undo.click();
    });
    expect(ops.filter((o) => o.kind === "item.uncomplete")).toEqual([
      { kind: "item.uncomplete", ref: { recordId: "r1" }, expectRevision: 3 },
      { kind: "item.uncomplete", ref: { recordId: "x2" }, expectRevision: 4 },
    ]);
  });

  it("cancels whole via item.setWhole", async () => {
    const { store, ops } = makeBag(writableSource);
    const { container } = mount(store);
    await openMenu(container);
    await act(async () => {
      (container.querySelector('.bcm2-row-wrap .bcm2-menu [data-role=cancel]') as HTMLButtonElement).click();
    });
    const confirm = document.querySelector(".bcm2-confirm");
    expect(confirm).not.toBeNull();
    expect(ops.length).toBe(0);
    await act(async () => {
      (confirm!.querySelector('button[data-role="confirm"]') as HTMLButtonElement).click();
    });
    expect(ops).toContainEqual({ kind: "item.setWhole", ref: { recordId: "r1" }, status: "取消", expectRevision: 3 });
  });

  it("disables more button when readonly", () => {
    const { store } = makeBag(readonlySource);
    const { container } = mount(store);
    const more = container.querySelector('article.bcm2-row[data-record-id="r1"] button[data-role="more"]') as HTMLButtonElement;
    expect(more).not.toBeNull();
    expect(more.disabled).toBe(true);
  });
});
