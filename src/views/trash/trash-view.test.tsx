// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import type { ApplyResult, Op, TrashResult, TrashRow } from "../../modules/store/contract";
import { STORAGE_OFFSET } from "../../modules/timezone/contract";
import { createFakeStoreBag, createFakeClock, createRealClock, emptyOptions, renderWithServices } from "../shared/testing";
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

describe("trash view", () => {
  it("空态显示 placeholder", async () => {
    const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const p = m.host.querySelector("p.bcm2-placeholder");
    expect(p?.textContent).toBe("回收站是空的");
    m.unmount();
  });

  it("按删除时间倒序", async () => {
    const rows = [
      trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: "2026-01-05T01:00:00Z" }),
      trashRow({ trashId: "t2", title: "乙公司", kind: "case", deletedAt: "2026-01-05T03:00:00Z" }),
      trashRow({ trashId: "t3", title: "年度税务", deletedAt: "2026-01-05T02:00:00Z" }),
    ];
    const bag = createFakeStoreBag({
      source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
      queryFlow: () => {
        throw new Error("unused");
      },
    });
    bag.store.query = ((spec: { view: string }) => {
      if (spec.view === "trash") return trashResult(rows);
      return trashResult([]);
    }) as typeof bag.store.query;
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const ids = Array.from(m.host.querySelectorAll("div.bcm2-trash-row")).map((el) => el.getAttribute("data-id"));
    expect(ids).toEqual(["t2", "t3", "t1"]);
    m.unmount();
  });

  it("恢复成功后该行消失", async () => {
    let rows: TrashRow[] = [trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: "2026-01-05T01:00:00Z" })];
    const ops: Op[] = [];
    const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
    bag.store.query = ((spec: { view: string }) => {
      if (spec.view === "trash") return trashResult(rows);
      return trashResult([]);
    }) as typeof bag.store.query;
    bag.store.apply = async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      if (op.kind === "trash.restore") {
        rows = [];
        bag.emit({ reason: "apply" });
        return { ok: true, revision: 4, changed: [] };
      }
      return { ok: true, revision: 4, changed: [] };
    };
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    await act(async () => {
      (m.host.querySelector('button[data-role="restore"]') as HTMLButtonElement | null)?.click();
      await flush();
    });
    const op = ops.find((o) => o.kind === "trash.restore");
    expect(op).toBeDefined();
    if (op && op.kind === "trash.restore") expect(op.trashId).toBe("t1");
    expect(m.host.querySelector("div.bcm2-trash-row")).toBeNull();
    m.unmount();
  });

  it("恢复失败显示 row-error", async () => {
    const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
    bag.store.query = ((spec: { view: string }) => {
      if (spec.view === "trash") return trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: "2026-01-05T01:00:00Z" })]);
      return trashResult([]);
    }) as typeof bag.store.query;
    bag.store.apply = async (): Promise<ApplyResult> => ({ ok: false, error: { code: "not_found" } });
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    await act(async () => {
      (m.host.querySelector('button[data-role="restore"]') as HTMLButtonElement | null)?.click();
      await flush();
    });
    const row = m.host.querySelector("div.bcm2-trash-row");
    expect(row?.getAttribute("data-state")).toBe("failed");
    expect(row?.querySelector("p.bcm2-row-error")?.textContent).toBe("E:not_found");
    m.unmount();
  });

  it("只读时恢复钮 disabled", async () => {
    const bag = createFakeStoreBag();
    bag.store.query = ((spec: { view: string }) => {
      if (spec.view === "trash") return trashResult([trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: "2026-01-05T01:00:00Z" })]);
      return trashResult([]);
    }) as typeof bag.store.query;
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const btn = m.host.querySelector('button[data-role="restore"]') as HTMLButtonElement | null;
    expect(btn?.disabled).toBe(true);
    m.unmount();
  });

  it("跨时区显示等于 formatLocal", async () => {
    const rows = [trashRow({ trashId: "t1", title: "甲公司事项", deletedAt: AT })];
    for (const zone of ["America/Sao_Paulo", "Asia/Shanghai"]) {
      const clock = createRealClock({ tz: zone });
      const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
      bag.store.query = ((spec: { view: string }) => {
        if (spec.view === "trash") return trashResult(rows);
        return trashResult([]);
      }) as typeof bag.store.query;
      const m = mount(bag.store, clock);
      await act(async () => {
        await flush();
      });
      const at = m.host.querySelector("time.bcm2-trash-at");
      expect(at?.textContent).toBe(clock.formatLocal(AT, clock.deviceTimeZone(), "datetime"));
      m.unmount();
    }
  });

  it("routine 行也出现在列表", async () => {
    const rows = [trashRow({ trashId: "t1", title: "样例机器人", kind: "routine", deletedAt: "2026-01-05T01:00:00Z" })];
    const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
    bag.store.query = ((spec: { view: string }) => {
      if (spec.view === "trash") return trashResult(rows);
      return trashResult([]);
    }) as typeof bag.store.query;
    const m = mount(bag.store);
    await act(async () => {
      await flush();
    });
    const row = m.host.querySelector('div.bcm2-trash-row[data-kind="routine"]');
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain("样例机器人");
    m.unmount();
  });
});
