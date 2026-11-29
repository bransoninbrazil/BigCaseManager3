// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { ApplyResult, Op } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, itemRow, caseRow, flowGroup, emptyOptions, renderWithServices } from "../shared/testing";
import { FlowView } from "./FlowView";
import { ItemForm } from "./forms/ItemForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function mount(store: ReturnType<typeof createFakeStoreBag>["store"], clock = createFakeClock()): { host: HTMLElement; unmount(): void } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(renderWithServices(store, clock, createElement(FlowView), { errorText: (e) => `E:${e.code}` }));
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

function flowWithItem(): ReturnType<typeof createFakeStoreBag>["store"] {
  const row = itemRow({ recordId: "r1", work: "甲公司事项", short: "甲", primary: "甲", secondary: "乙" });
  const bag = createFakeStoreBag({
    source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
    queryFlow: () => ({
      view: "flow",
      rows: [row],
      groups: [flowGroup({ primary: "甲", secondary: "乙", colorKey: "c", case: null, rows: [row] })],
      counts: { visible: 1, status: { open: 1, done: 0, all: 1 }, who: { mine: 1, others: 0, all: 1 }, botsHidden: 0 },
      options: emptyOptions({ primaries: ["甲"], secondaries: ["乙"] }),
      revision: 5,
    }),
  });
  return bag.store;
}

function flowWithCase(): ReturnType<typeof createFakeStoreBag>["store"] {
  const c = caseRow({ caseId: "c1", name: "乙公司", primary: "甲", secondary: "乙" });
  const bag = createFakeStoreBag({
    source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
    queryFlow: () => ({
      view: "flow",
      rows: [],
      groups: [flowGroup({ primary: "甲", secondary: "乙", colorKey: "c", case: c, rows: [] })],
      counts: { visible: 0, status: { open: 0, done: 0, all: 0 }, who: { mine: 0, others: 0, all: 0 }, botsHidden: 0 },
      options: emptyOptions({ primaries: ["甲"], secondaries: ["乙"], cases: [c] }),
      revision: 7,
    }),
  });
  return bag.store;
}

async function dblClickRow(host: HTMLElement): Promise<void> {
  const row = host.querySelector("article.bcm2-row") as HTMLElement | null;
  expect(row).not.toBeNull();
  await act(async () => {
    row?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
  });
}

describe("flow delete", () => {
  it("编辑事项表单删除发 item.delete", async () => {
    const ops: Op[] = [];
    const store = flowWithItem();
    const orig = store.apply.bind(store);
    store.apply = async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      return orig(op);
    };
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    await dblClickRow(m.host);
    const del = m.host.querySelector('section.bcm2-form[data-kind="item"] button.bcm2-delete[data-role="delete"]') as HTMLButtonElement | null;
    expect(del).not.toBeNull();
    await act(async () => {
      del?.click();
      await flush();
    });
    const op = ops.find((o) => o.kind === "item.delete");
    expect(op).toBeDefined();
    if (op && op.kind === "item.delete") {
      expect(op.ref.recordId).toBe("r1");
      expect(op.expectRevision).toBe(5);
    }
    m.unmount();
  });

  it("编辑大事项表单删除发 case.delete", async () => {
    const ops: Op[] = [];
    const store = flowWithCase();
    const orig = store.apply.bind(store);
    store.apply = async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      return orig(op);
    };
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    const editBtn = m.host.querySelector('button[data-role="edit"]') as HTMLButtonElement | null;
    expect(editBtn).not.toBeNull();
    await act(async () => {
      editBtn?.click();
      await flush();
    });
    const del = m.host.querySelector('section.bcm2-form[data-kind="case"] button.bcm2-delete[data-role="delete"]') as HTMLButtonElement | null;
    expect(del).not.toBeNull();
    await act(async () => {
      del?.click();
      await flush();
    });
    const op = ops.find((o) => o.kind === "case.delete");
    expect(op).toBeDefined();
    if (op && op.kind === "case.delete") {
      expect(op.ref.caseId).toBe("c1");
      expect(op.expectRevision).toBe(7);
    }
    m.unmount();
  });

  it("删除成功弹已删除文案并可撤销", async () => {
    const ops: Op[] = [];
    const store = flowWithItem();
    store.apply = async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      if (op.kind === "item.delete") return { ok: true, revision: 6, changed: [], trashId: "t1" };
      if (op.kind === "trash.restore") return { ok: true, revision: 7, changed: [] };
      return { ok: true, revision: 6, changed: [] };
    };
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    await dblClickRow(m.host);
    const del = m.host.querySelector('button.bcm2-delete[data-role="delete"]') as HTMLButtonElement | null;
    await act(async () => {
      del?.click();
      await flush();
    });
    const toast = document.querySelector(".bcm2-toast");
    expect(toast?.textContent).toContain("已删除「甲公司事项」");
    const undo = document.querySelector(".bcm2-toast-undo") as HTMLButtonElement | null;
    expect(undo).not.toBeNull();
    await act(async () => {
      undo?.click();
      await flush();
    });
    const restore = ops.find((o) => o.kind === "trash.restore");
    expect(restore).toBeDefined();
    if (restore && restore.kind === "trash.restore") {
      expect(restore.trashId).toBe("t1");
      expect(restore.expectRevision).toBe(6);
    }
    m.unmount();
  });

  it("journal_failed 时删除提示只 1 条且文字精确、不含「已保存」", async () => {
    const store = flowWithItem();
    store.apply = async (op: Op): Promise<ApplyResult> => {
      if (op.kind === "item.delete")
        return { ok: true, revision: 6, changed: [], trashId: "t1", warnings: [{ code: "journal_failed" }] };
      return { ok: true, revision: 6, changed: [] };
    };
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    await dblClickRow(m.host);
    const del = m.host.querySelector('button.bcm2-delete[data-role="delete"]') as HTMLButtonElement | null;
    await act(async () => {
      del?.click();
      await flush();
    });
    const toasts = document.querySelectorAll(".bcm2-toast");
    expect(toasts.length).toBe(1);
    const text = toasts[0]?.querySelector(":scope > span")?.textContent ?? "";
    expect(text).toBe("已删除「甲公司事项」，日志未记上");
    expect(toasts[0]?.textContent ?? "").not.toContain("已保存");
    m.unmount();
  });

  it("撤销失败显示 errorText", async () => {
    const store = flowWithItem();
    store.apply = async (op: Op): Promise<ApplyResult> => {
      if (op.kind === "item.delete") return { ok: true, revision: 6, changed: [], trashId: "t1" };
      if (op.kind === "trash.restore") return { ok: false, error: { code: "not_found" } };
      return { ok: true, revision: 6, changed: [] };
    };
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    await dblClickRow(m.host);
    const del = m.host.querySelector('button.bcm2-delete[data-role="delete"]') as HTMLButtonElement | null;
    await act(async () => {
      del?.click();
      await flush();
    });
    const undo = document.querySelector(".bcm2-toast-undo") as HTMLButtonElement | null;
    await act(async () => {
      undo?.click();
      await flush();
    });
    const toast = document.querySelector(".bcm2-toast");
    expect(toast?.textContent).toContain("E:not_found");
    m.unmount();
  });

  it("只读时删除钮 disabled", async () => {
    const row = itemRow({ recordId: "r1", work: "甲公司事项", primary: "甲", secondary: "乙" });
    const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const clock = createFakeClock();
    act(() => {
      root.render(
        renderWithServices(
          bag.store,
          clock,
          createElement(ItemForm, {
            mode: "edit",
            row,
            options: emptyOptions({ primaries: ["甲"], secondaries: ["乙"] }),
            revision: 5,
            store: bag.store,
            clock,
            tz: clock.deviceTimeZone(),
            writable: false,
            errorText: (e) => `E:${e.code}`,
            onClose: () => {},
            onSaved: () => {},
          }),
          { errorText: (e) => `E:${e.code}` },
        ),
      );
    });
    await act(async () => {
      await flush();
    });
    const del = host.querySelector('button.bcm2-delete[data-role="delete"]') as HTMLButtonElement | null;
    expect(del).not.toBeNull();
    expect(del?.disabled).toBe(true);
    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
