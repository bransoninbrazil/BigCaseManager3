// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import type { ApplyResult, Op, TrashResult, TrashRow } from "../../modules/store/contract";
import { STORAGE_OFFSET } from "../../modules/timezone/contract";
import { createFakeStoreBag, createFakeClock, emptyOptions, renderWithServices } from "../shared/testing";
import { TrashView } from "./TrashView";

const AT = `2026-01-05T10:00:00${STORAGE_OFFSET}`;

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function trashRow(p: Partial<TrashRow> & { trashId: string; title: string; deletedAt: string }): TrashRow {
  return { kind: "item", ...p };
}

function trashResult(rows: readonly TrashRow[], revision = 3): TrashResult {
  return {
    view: "trash",
    rows,
    counts: { all: rows.length, visible: rows.length, byKind: { case: 0, item: rows.length, routine: 0, "routine-act": 0, daily: 0, "daily-group": 0, person: 0 } },
    options: emptyOptions(),
    revision,
  };
}

function mount(store: ReturnType<typeof createFakeStoreBag>["store"], clock = createFakeClock()): { host: HTMLElement; unmount(): void } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(renderWithServices(store, clock, createElement(TrashView), { errorText: (e) => `E:${e.code}` }));
  });
  return {
    host,
    unmount() {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("trash purge", () => {
  it("purge 打开确认框，取消后无 op 且确认框消失", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryTrash: () => trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: AT })]),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const purge = m.host.querySelector<HTMLButtonElement>("button[data-role=purge]");
    expect(purge).not.toBeNull();
    act(() => {
      purge?.click();
    });
    await act(async () => {
      await flush();
    });
    expect(m.host.querySelector(".bcm2-confirm")).not.toBeNull();
    const cancel = m.host.querySelector<HTMLButtonElement>("[data-role=cancel]");
    expect(cancel).not.toBeNull();
    act(() => {
      cancel?.click();
    });
    await act(async () => {
      await flush();
    });
    expect(ops).toHaveLength(0);
    expect(m.host.querySelector(".bcm2-confirm")).toBeNull();
    m.unmount();
  });

  it("purge 确认后发出 trash.purge", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryTrash: () => trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: AT })]),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const purge = m.host.querySelector<HTMLButtonElement>("button[data-role=purge]");
    act(() => {
      purge?.click();
    });
    await act(async () => {
      await flush();
    });
    const confirm = m.host.querySelector<HTMLButtonElement>("[data-role=confirm]");
    expect(confirm).not.toBeNull();
    act(() => {
      confirm?.click();
    });
    await act(async () => {
      await flush();
    });
    expect(ops).toHaveLength(1);
    expect(ops[0]).toEqual({ kind: "trash.purge", trashId: "t1", expectRevision: 3 });
    m.unmount();
  });

  it("purge-all 确认后发出 trash.purgeAll", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryTrash: () => trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: AT })]),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const purgeAll = m.host.querySelector<HTMLButtonElement>("button[data-role=purge-all]");
    expect(purgeAll).not.toBeNull();
    act(() => {
      purgeAll?.click();
    });
    await act(async () => {
      await flush();
    });
    const confirm = m.host.querySelector<HTMLButtonElement>("[data-role=confirm]");
    expect(confirm).not.toBeNull();
    act(() => {
      confirm?.click();
    });
    await act(async () => {
      await flush();
    });
    expect(ops).toHaveLength(1);
    expect(ops[0]).toEqual({ kind: "trash.purgeAll", expectRevision: 3 });
    m.unmount();
  });

  it("空回收站时 purge-all 禁用", async () => {
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryTrash: () => trashResult([]),
      applyOp: async () => ({ ok: true, revision: 4, changed: [] } as ApplyResult),
    });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const purgeAll = m.host.querySelector<HTMLButtonElement>("button[data-role=purge-all]");
    expect(purgeAll).not.toBeNull();
    expect(purgeAll?.disabled).toBe(true);
    m.unmount();
  });

  it("只读数据源时 purge 与 purge-all 均禁用", async () => {
    const bag = createFakeStoreBag({
      source: { kind: "official-ro", root: "", writable: false, sandboxExists: false },
      queryTrash: () => trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: AT })]),
      applyOp: async () => ({ ok: true, revision: 4, changed: [] } as ApplyResult),
    });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const purge = m.host.querySelector<HTMLButtonElement>("button[data-role=purge]");
    const purgeAll = m.host.querySelector<HTMLButtonElement>("button[data-role=purge-all]");
    expect(purge).not.toBeNull();
    expect(purgeAll).not.toBeNull();
    expect(purge?.disabled).toBe(true);
    expect(purgeAll?.disabled).toBe(true);
    m.unmount();
  });

  it("purgeAll 失败时显示错误文字", async () => {
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryTrash: () => trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: AT })]),
      applyOp: async () => ({ ok: false, error: { code: "io_failed" } } as ApplyResult),
    });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const purgeAll = m.host.querySelector<HTMLButtonElement>("button[data-role=purge-all]");
    act(() => {
      purgeAll?.click();
    });
    await act(async () => {
      await flush();
    });
    const confirm = m.host.querySelector<HTMLButtonElement>("[data-role=confirm]");
    expect(confirm).not.toBeNull();
    act(() => {
      confirm?.click();
    });
    await act(async () => {
      await flush();
    });
    const err = m.host.querySelector(".bcm2-trash-head .bcm2-row-error");
    expect(err).not.toBeNull();
    expect(err?.textContent).toBe("E:io_failed");
    m.unmount();
  });
});
