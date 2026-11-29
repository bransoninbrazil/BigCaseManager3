// @vitest-environment jsdom
// 0.1.0 正式数据（可写）界面：三选一 + 两步确认、启动检查只读条、最近修改/撤销、租约条、「放弃/撤销」文案。假 store、假名，路径只用库内相对路径。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import type { LeaseState, RecentWrite, Result, SourceKind, SourceState, Store, StoreEvent } from "../modules/store/contract";
import { all, cleanup, click, flush, q, show } from "../views/shared/dom-test";
import { createFakeClock, createFakeStore, createFakeStoreBag, emptyOptions } from "../views/shared/testing";
import { renderBcm2Settings } from "./settings/SettingsTab";
import { errorText } from "./errors/codes-zh";
import { sourceBadge, UNDO_ONLY_LATEST } from "./source-kinds";
import { ReadonlyReasonBar } from "./ReadonlyReasonBar";
import { RecentWritesBar } from "./RecentWritesBar";
import { LeaseBar } from "./LeaseBar";
import { AppShell } from "./AppShell";
import { createRegistry } from "./registry";

afterEach(cleanup);
const S = (kind: SourceKind, o: Partial<SourceState> = {}): SourceState => ({ kind, root: kind === "sandbox" ? "99-System/bigcase-bcm2-sandbox/data" : "99-System/bigcase", writable: kind !== "official-ro", sandboxExists: true, ...o });
const FORCED = (kind: SourceKind): SourceState => S(kind, { writable: false, forceReadonly: true, reason: "needs_repair" });
async function settle(): Promise<void> { for (let i = 0; i < 12; i++) await Promise.resolve(); }

describe("sourceBadge", () => {
  it("四种状态文字", () => {
    expect(sourceBadge(S("official-rw"))).toBe("正式数据·可写");
    expect(sourceBadge(FORCED("official-rw"))).toBe("正式数据·只读（检查未过）");
    expect(sourceBadge(S("official-ro"))).toBe("正式数据·只读");
    expect(sourceBadge(S("sandbox"))).toBe("沙盒");
    expect(sourceBadge(FORCED("sandbox"))).toBe("沙盒·只读（检查未过）");
  });
});

describe("设置页单一正式可写模式", () => {
  it("只显示正式数据可写，旧只读/沙盒状态也不提供其它切换选项", () => {
    const store = createFakeStore({ source: S("official-ro") });
    const el = document.createElement("div");
    renderBcm2Settings(el, store, { errorText });
    const inputs = el.querySelectorAll<HTMLInputElement>('input[type="radio"][name="bcm2-source"]');
    expect(Array.from(inputs, (input) => input.value)).toEqual(["official-rw"]);
    expect(inputs[0]?.checked).toBe(true);
    expect(el.querySelector(".bcm2-confirm")).toBeNull();
    expect(el.querySelector("input[value=sandbox]")).toBeNull();
  });
});

describe("启动检查只读条", () => {
  it("needs_repair：显示原因和「去数据检查」，没有修复按钮；不需要时不显示", () => {
    const go = vi.fn();
    const h = show(createElement(ReadonlyReasonBar, { store: createFakeStore({ source: FORCED("official-rw") }), errorText, onGoCheck: go }));
    const bar = q(h, '.bcm2-readonly-reason[data-code="needs_repair"]');
    expect(bar.textContent).toContain(errorText({ code: "needs_repair" }));
    expect(bar.textContent).toContain("不会自动修");
    expect(all(bar, "button").map((b) => b.getAttribute("data-role"))).toEqual(["go-check"]);
    click(q(bar, '[data-role="go-check"]'));
    expect(go).toHaveBeenCalledTimes(1);
    cleanup();
    const h2 = show(createElement(ReadonlyReasonBar, { store: createFakeStore({ source: S("official-rw") }), errorText, onGoCheck: go }));
    expect(h2.querySelector(".bcm2-readonly-reason")).toBeNull();
  });
  it("壳层：点「去数据检查」打开设置页的数据检查页签；页头标签显示检查未过", async () => {
    const bag = createFakeStoreBag({ source: FORCED("official-rw"), queryFlow: () => ({ view: "flow", groups: [], rows: [], revision: 1, counts: { visible: 0, status: { open: 0, done: 0, all: 0 }, who: { mine: 0, others: 0, all: 0 }, botsHidden: 0 }, options: emptyOptions() }) });
    const h = show(createElement(AppShell, { store: bag.store, clock: createFakeClock(), registry: createRegistry() }));
    await flush();
    expect(q(h, ".bcm2-source").textContent).toBe("正式数据·只读（检查未过）");
    expect(q(h, ".bcm2-source").getAttribute("data-writable")).toBe("false");
    click(q(h, '.bcm2-readonly-reason [data-role="go-check"]'));
    await flush();
    expect(q(h, "main.bcm2-view").getAttribute("data-view")).toBe("settings");
    expect(q(h, 'button[role=tab][data-tab="check"]').getAttribute("aria-selected")).toBe("true");
  });
});

describe("最近修改与「撤销这次修改」", () => {
  // 数据层顺序：先旧后新（最后一条最新）
  const W: RecentWrite[] = [
    { id: "w2", time: "2026-01-05T10:00:00.000+08:00", summary: "新建 1 条事项", keys: [] },
    { id: "w3", time: "2026-01-05T10:30:00.000+08:00", summary: "改了 1 条事项", keys: [] },
  ];
  function mount(o: { source?: SourceState; list?: RecentWrite[]; undo?: (id: string) => Promise<Result<{ revision: number }>> } = {}) {
    let list = o.list ?? W;
    const undone: string[] = [];
    const listeners = new Set<(e: StoreEvent) => void>();
    const changed = vi.fn();
    const store: Store = {
      ...createFakeStore({ source: o.source ?? S("official-rw") }),
      recentWrites: () => list,
      undoWrite: async (id) => {
        undone.push(id);
        const r = o.undo ? await o.undo(id) : { ok: true as const, value: { revision: 2 } };
        if (r.ok) list = list.slice(0, -1);
        return r;
      },
      subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
    };
    const h = show(createElement(RecentWritesBar, { store, clock: createFakeClock(), errorText, onChanged: changed }));
    return { h, undone, changed, emit: () => act(() => { for (const l of listeners) l({ revision: 3, seq: 1, changed: [], reason: "undo" }); }) };
  }
  it("只有最近一条能撤销，其余禁用并说明；不显示路径", () => {
    const m = mount();
    expect(q(m.h, ".bcm2-recent").getAttribute("data-count")).toBe("2");
    click(q(m.h, '[data-role="recent-toggle"]'));
    const items = all(m.h, "li.bcm2-recent-item");
    expect(items.map((li) => li.getAttribute("data-id"))).toEqual(["w3", "w2"]);
    expect(items.map((li) => li.getAttribute("data-latest"))).toEqual(["true", "false"]);
    const b0 = items[0]!.querySelector<HTMLButtonElement>('[data-role="undo"]')!;
    const b1 = items[1]!.querySelector<HTMLButtonElement>('[data-role="undo"]')!;
    expect(b0.textContent).toBe("撤销这次修改");
    expect(b0.disabled).toBe(false);
    expect(b1.disabled).toBe(true);
    expect(b1.title).toBe(UNDO_ONLY_LATEST);
    expect(m.h.textContent ?? "").not.toContain("99-System");
  });
  it("撤销要二次确认：取消不撤；确认后按 id 撤销并通知壳层", async () => {
    const m = mount();
    click(q(m.h, '[data-role="recent-toggle"]'));
    click(all(m.h, 'li.bcm2-recent-item [data-role="undo"]')[0]!);
    expect(q(m.h, ".bcm2-confirm-title").textContent).toBe("撤销这次修改？");
    click(q(m.h, '.bcm2-confirm [data-role="cancel"]'));
    expect(m.undone).toEqual([]);
    click(all(m.h, 'li.bcm2-recent-item [data-role="undo"]')[0]!);
    click(q(m.h, '.bcm2-confirm [data-role="confirm"]'));
    await flush();
    expect(m.undone).toEqual(["w3"]);
    expect(m.changed).toHaveBeenCalled();
    expect(all(m.h, "li.bcm2-recent-item").length).toBe(1);
  });
  it("undo_unavailable：显示中文错误", async () => {
    const m = mount({ undo: async () => ({ ok: false, error: { code: "undo_unavailable" } }) });
    click(q(m.h, '[data-role="recent-toggle"]'));
    click(all(m.h, 'li.bcm2-recent-item [data-role="undo"]')[0]!);
    click(q(m.h, '.bcm2-confirm [data-role="confirm"]'));
    await flush();
    expect(q(m.h, '.bcm2-recent-error[data-kind="error"]').textContent).toBe(errorText({ code: "undo_unavailable" }));
  });
  it("正式只读不显示；检查未过（不可写）时撤销按钮禁用", () => {
    expect(mount({ source: S("official-ro") }).h.querySelector(".bcm2-recent")).toBeNull();
    cleanup();
    const m = mount({ source: FORCED("official-rw") });
    click(q(m.h, '[data-role="recent-toggle"]'));
    expect(all(m.h, 'li.bcm2-recent-item [data-role="undo"]').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });
  it("沙盒写入也列出；数据层事件后重读", () => {
    const m = mount({ source: S("sandbox"), list: W.slice(1) });
    expect(q(m.h, ".bcm2-recent").getAttribute("data-source")).toBe("sandbox");
    m.emit();
    expect(q(m.h, ".bcm2-recent").getAttribute("data-count")).toBe("1");
  });
});

describe("租约条：正式数据（可写）", () => {
  function mount(source: SourceState, claim?: () => Promise<Result<LeaseState>>) {
    const lease: LeaseState = { writer: false, deviceId: null, expiresAt: null, vaultName: "Example" };
    const store: Store = { ...createFakeStore({ source }), leaseState: () => lease, claimWriter: claim ?? (async () => ({ ok: true, value: { ...lease, writer: true } })) };
    return show(createElement(LeaseBar, { store, errorText, onChanged: () => {} }));
  }
  it("official-rw 且本机不是写入设备：显示「设为写入设备」；official-ro 不显示", () => {
    expect(q(mount(S("official-rw")), 'button[data-role="claim-writer"]').textContent).toBe("设为写入设备");
    cleanup();
    expect(mount(S("official-ro")).querySelector(".bcm2-lease")).toBeNull();
  });
  it("claimWriter 返回 old_plugin_active：显示中文说明", async () => {
    const h = mount(S("official-rw"), async () => ({ ok: false, error: { code: "old_plugin_active" } }));
    click(q(h, 'button[data-role="claim-writer"]'));
    await flush();
    expect(q(h, ".bcm2-lease-error").textContent).toBe("旧插件还在启用，请先在 Obsidian「第三方插件」里停用它，再设为写入设备");
  });
});
