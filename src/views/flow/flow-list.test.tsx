// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { FlowResult, Op, ApplyResult, Store } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";
import * as rowLabel from "./forms/row-label";

const WRITABLE = { kind: "official-rw", root: "", writable: true, sandboxExists: false } as const;
const READONLY = { ...WRITABLE, writable: false } as const;

function baseResult(): FlowResult {
  const rows = [
    itemRow({ recordId: "r1", short: "甲", work: "甲公司事项", rhythm: "每周", due: "2026-01-05T00:00:00Z", status: "未开始", owners: ["张三样例"], kind: "未完事项", primary: "work", colorKey: "work", caseId: "c1", caseName: "甲公司事项", revision: 3 }),
    itemRow({ recordId: "r2", short: "乙", work: "乙公司", rhythm: "每月", due: null, status: "进行中", owners: ["李四样例"], kind: "临时追加", primary: "work", colorKey: "work", caseId: "c1", caseName: "甲公司事项", revision: 3 }),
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
      visible: 2,
      status: { open: 2, done: 0, all: 2 },
      who: { mine: 1, others: 1, all: 2 },
      botsHidden: 0,
    },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } }),
    revision: 3,
  };
}

function doneResult(): FlowResult {
  const rows = [
    itemRow({ recordId: "r1", short: "甲", work: "甲公司事项", rhythm: "每周", due: "2026-01-05T00:00:00Z", status: "完成", owners: ["张三样例"], kind: "未完事项", primary: "work", colorKey: "work", caseId: "c1", caseName: "甲公司事项", revision: 3 }),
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
      status: { open: 0, done: 1, all: 1 },
      who: { mine: 1, others: 0, all: 1 },
      botsHidden: 0,
    },
    options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } }),
    revision: 3,
  };
}

function mount(store: Store): { container: HTMLElement; unmount(): void } {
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

describe("FlowView 列表", () => {
  it("渲染行数等于 counts.visible", () => {
    const bag = createFakeStoreBag({ queryFlow: () => baseResult() });
    const m = mount(bag.store);
    expect(m.container.querySelectorAll("article.bcm2-row").length).toBe(2);
    m.unmount();
  });

  it("完成未完行发 item.completeStage 且出 Toast", async () => {
    const calls: Op[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => baseResult(),
      applyOp: async (op) => {
        calls.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    const dot = m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement;
    await act(async () => {
      dot.click();
    });
    expect(calls.length).toBe(1);
    const op = calls[0];
    expect(op?.kind).toBe("item.completeStage");
    if (op?.kind === "item.completeStage") {
      expect(op.ref.recordId).toBe("r1");
      expect(op.expectRevision).toBe(3);
    }
    expect(document.querySelector(".bcm2-toast")).not.toBeNull();
    m.unmount();
  });

  it("失败可重试", async () => {
    let n = 0;
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => baseResult(),
      applyOp: async () => {
        n += 1;
        if (n === 1) return { ok: false, error: { code: "io_failed" } };
        return { ok: true, revision: 5, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    const dot = m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement;
    await act(async () => {
      dot.click();
    });
    const retry = m.container.querySelector(".bcm2-retry") as HTMLButtonElement;
    expect(retry).not.toBeNull();
    await act(async () => {
      retry.click();
    });
    expect(n).toBe(2);
    m.unmount();
  });

  it("只读时圆点 disabled 且 title 正确", () => {
    const bag = createFakeStoreBag({ queryFlow: () => baseResult(), source: READONLY });
    const m = mount(bag.store);
    const dot = m.container.querySelector(".bcm2-dot") as HTMLButtonElement;
    expect(dot.disabled).toBe(true);
    expect(dot.title).toBe("正式数据当前不可写，请检查写入设备状态和数据检查结果");
    m.unmount();
  });

  it("只读时工具条与组头写入钮 disabled 且 title 正确", () => {
    const bag = createFakeStoreBag({ queryFlow: () => baseResult(), source: READONLY });
    const m = mount(bag.store);
    const btns = m.container.querySelectorAll<HTMLButtonElement>(
      '.bcm2-flow-actions button[data-role^="new-"], .bcm2-group-head .bcm2-actions button',
    );
    expect(btns.length).toBe(6);
    for (const b of btns) {
      expect(b.disabled).toBe(true);
      expect(b.title).toBe("正式数据当前不可写，请检查写入设备状态和数据检查结果");
    }
    const up = m.container.querySelector<HTMLButtonElement>('.bcm2-group-head button[data-role="move-up"]');
    const down = m.container.querySelector<HTMLButtonElement>('.bcm2-group-head button[data-role="move-down"]');
    expect(up).not.toBeNull();
    expect(down).not.toBeNull();
    expect(up?.disabled).toBe(true);
    expect(down?.disabled).toBe(true);
    expect(m.container.querySelectorAll('.bcm2-group-head button[data-role="delete"]').length).toBe(0);
    m.unmount();
  });

  it("已完成行点圆点发 item.uncomplete（无 restoreTo）", async () => {
    const calls: Op[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => doneResult(),
      applyOp: async (op) => {
        calls.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    expect(calls.length).toBe(1);
    expect(calls[0]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" }, expectRevision: 3 });
    expect(calls[0] && "restoreTo" in calls[0]).toBe(false);
    m.unmount();
  });

  it("uncomplete 返回 need_restore_status 后行内选择并带 restoreTo 重发", async () => {
    const calls: Op[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => doneResult(),
      applyOp: async (op) => {
        calls.push(op);
        if (calls.length === 1) {
          return { ok: false, error: { code: "need_restore_status", field: "status", choices: ["未开始", "进行中", "延期"] } };
        }
        if (calls.length === 2) return { ok: false, error: { code: "io_failed" } };
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    const pick = m.container.querySelector(".bcm2-restore-pick") as HTMLElement;
    expect(pick).not.toBeNull();
    const row = m.container.querySelector("article.bcm2-row") as HTMLElement;
    expect(row.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      (m.container.querySelector('.bcm2-restore-pick button[data-value="进行中"]') as HTMLButtonElement).click();
    });
    expect(calls[1]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" }, restoreTo: "进行中", expectRevision: 3 });
    // 失败后重试：原样重发带 restoreTo 的撤销（上轮审合断言，保留）
    await act(async () => {
      (m.container.querySelector(".bcm2-retry") as HTMLButtonElement).click();
    });
    expect(calls[2]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" }, restoreTo: "进行中", expectRevision: 3 });
    m.unmount();
  });

  it("完成成功后提示条撤销走同一路径", async () => {
    const calls: Op[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => baseResult(),
      applyOp: async (op) => {
        calls.push(op);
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
    expect(calls.length).toBe(2);
    expect(calls[1]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" }, expectRevision: 3 });
    expect(calls[1] && "restoreTo" in calls[1]).toBe(false);
    m.unmount();
  });

  it("撤销返回 need_restore_status 时行内选择", async () => {
    const calls: Op[] = [];
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => baseResult(),
      applyOp: async (op) => {
        calls.push(op);
        if (calls.length === 2) {
          return { ok: false, error: { code: "need_restore_status", field: "status", choices: ["未开始", "进行中", "延期"] } };
        }
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    await act(async () => {
      (document.querySelector(".bcm2-toast-undo") as HTMLButtonElement).click();
    });
    expect(m.container.querySelector(".bcm2-restore-pick")).not.toBeNull();
    await act(async () => {
      (m.container.querySelector('.bcm2-restore-pick button[data-value="未开始"]') as HTMLButtonElement).click();
    });
    expect(calls[2]).toMatchObject({ kind: "item.uncomplete", ref: { recordId: "r1" }, restoreTo: "未开始", expectRevision: 3 });
    m.unmount();
  });

  it("撤销选状态后失败文案用行名而非 recordId", async () => {
    const spy = vi.spyOn(rowLabel, "rowLabelOf");
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => doneResult(),
      applyOp: async (op) => {
        if (op.kind === "item.uncomplete" && "restoreTo" in op) {
          return { ok: false, error: { code: "io_failed" } };
        }
        if (op.kind === "item.uncomplete") {
          return { ok: false, error: { code: "need_restore_status", field: "status", choices: ["未开始", "进行中", "延期"] } };
        }
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    await act(async () => {
      (m.container.querySelector('.bcm2-restore-pick button[data-value="进行中"]') as HTMLButtonElement).click();
    });
    const err = m.container.querySelector(".bcm2-row-error");
    expect(err).not.toBeNull();
    expect(err?.textContent).toBe("io_failed");
    expect(spy).toHaveBeenCalled();
    const labels = spy.mock.results.map((r) => r.value).filter((v): v is string => typeof v === "string");
    expect(labels.some((v) => v.includes("甲公司事项"))).toBe(true);
    expect(labels.some((v) => v === "r1")).toBe(false);
    spy.mockRestore();
    m.unmount();
  });

  it("全部档完成后行不再 leaving", async () => {
    vi.useFakeTimers();
    let done = false;
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => {
        const r = baseResult();
        if (!done) return r;
        const rows = r.rows.map((x) => (x.recordId === "r1" ? { ...x, status: "完成" as const } : x));
        return { ...r, rows, groups: r.groups.map((g) => ({ ...g, rows })) };
      },
      applyOp: async (op) => {
        if (op.kind === "item.completeStage") done = true;
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      (m.container.querySelector("article.bcm2-row .bcm2-dot") as HTMLButtonElement).click();
    });
    const row = m.container.querySelector('article.bcm2-row[data-record-id="r1"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.getAttribute("data-state")).toBe("leaving");
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    const after = m.container.querySelector('article.bcm2-row[data-record-id="r1"]') as HTMLElement;
    expect(after).not.toBeNull();
    expect(after.getAttribute("data-state")).not.toBe("leaving");
    m.unmount();
    vi.useRealTimers();
  });
});
