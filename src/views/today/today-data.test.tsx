// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach, vi } from "vitest";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DoneRow, MoveTarget } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, emptyOptions, itemRow, renderWithServices } from "../shared/testing";
import type { TodayFilter } from "./today-layout";
import type { FixedRef, TodayFixedVM, TodayPort, TodayVM, TodayWrite } from "./today-port";
import { TodayView } from "./TodayView";
import type { TodayPrefs, TodayPrefsStore } from "./today-prefs";

const writable = { kind: "sandbox" as const, root: "", writable: true, sandboxExists: true };
const readonly = { kind: "official-ro" as const, root: "", writable: false, sandboxExists: false };
const r1 = itemRow({ recordId: "r1", kind: "临时追加", work: "甲公司申报", primary: "工作", secondary: "甲公司" });
const r0 = itemRow({ recordId: "r0", work: "甲公司待定", primary: "工作", secondary: "甲公司", due: null });
const r3 = itemRow({ recordId: "r3", work: "甲公司复核", primary: "工作", secondary: "乙公司" });
const r2 = itemRow({ recordId: "r2", work: "乙公司年审", primary: "工作", secondary: "乙公司" });
const r9: DoneRow = { ...itemRow({ recordId: "r9", work: "乙公司归档", status: "完成" }), doneAt: null, temp: false, undoable: true };
const vm: TodayVM = {
  day: "2026-01-05",
  cards: [
    { bucket: "overdue", count: 0, groups: [] },
    { bucket: "today", count: 2, groups: [
      { key: "工作/甲公司", primary: "工作", secondary: "甲公司", colorKey: "", rows: [r1] },
      { key: "工作/乙公司", primary: "工作", secondary: "乙公司", colorKey: "", rows: [r3] },
    ] },
    { bucket: "tomorrow", count: 1, groups: [{ key: "工作/乙公司", primary: "工作", secondary: "乙公司", colorKey: "", rows: [r2] }] },
    { bucket: "dayAfter", count: 0, groups: [] },
  ],
  undated: { count: 1, groups: [{ key: "工作/甲公司", primary: "工作", secondary: "甲公司", colorKey: "", rows: [r0] }] },
  fixed: [
    { rowId: "rt1#a1", kind: "routine", recordId: "rt1", actId: "a1", title: "甲公司周会", primary: "工作", secondary: "甲公司", colorKey: "", owners: ["张三"], time: "09:00", zone: "巴西", mark: null },
  ],
  fixedDone: [
    { rowId: "d1", kind: "daily", recordId: "d1", actId: null, title: "乙公司日报", primary: "工作", secondary: "乙公司", colorKey: "", owners: ["李四"], time: null, zone: null, mark: "done" },
  ],
  done: [{ day: "2026-01-04", rows: [r9] }],
  counts: { visible: 3, who: { mine: 2, others: 1, all: 3 }, undated: 1, fixed: 1, done: 2, botsHidden: 0 },
  options: emptyOptions({ primaries: ["工作"] }),
  revision: 5,
};
interface Calls {
  load: TodayFilter[]; check: FixedRef[]; skip: FixedRef[]; uncheck: FixedRef[];
  reschedule: Array<{ recordId: string; to: string; move?: MoveTarget }>;
  regroup: Array<{ recordId: string; to: MoveTarget }>;
  complete: string[]; uncomplete: string[]; undo: string[];
}
function fakePort(): { port: TodayPort; calls: Calls } {
  const calls: Calls = { load: [], check: [], skip: [], uncheck: [], reschedule: [], regroup: [], complete: [], uncomplete: [], undo: [] };
  let current: TodayVM = { ...vm, fixed: [...vm.fixed], fixedDone: [...vm.fixedDone] };
  const rowKey = (ref: FixedRef): string => ref.kind === "routine" ? `${ref.recordId}#${ref.actId}` : ref.recordId;
  const restore = (row: TodayFixedVM): void => {
    current = { ...current, fixed: [...current.fixed.filter((r) => r.rowId !== row.rowId), { ...row, mark: null }], fixedDone: current.fixedDone.filter((r) => r.rowId !== row.rowId) };
  };
  const okWith = (label: string): TodayWrite => ({ ok: true, undo: async () => { calls.undo.push(label); return { ok: true }; } });
  const port: TodayPort = {
    load: (f) => { calls.load.push(f); return current; },
    subscribe: () => () => {},
    checkToday: async (ref) => {
      calls.check.push(ref);
      const row = current.fixed.find((r) => r.rowId === rowKey(ref));
      if (row) current = { ...current, fixed: current.fixed.filter((r) => r.rowId !== row.rowId), fixedDone: [...current.fixedDone, { ...row, mark: "done" }] };
      return { ok: true, undo: async () => { calls.undo.push("check"); if (row) restore(row); return { ok: true }; } };
    },
    uncheckToday: async (ref) => {
      calls.uncheck.push(ref);
      const row = current.fixedDone.find((r) => r.rowId === rowKey(ref));
      if (row) restore(row);
      return { ok: true };
    },
    skipToday: async (ref) => { calls.skip.push(ref); return okWith("skip"); },
    reschedule: async (recordId, to, move) => { calls.reschedule.push(move ? { recordId, to, move } : { recordId, to }); return okWith("reschedule"); },
    regroup: async (recordId, to) => { calls.regroup.push({ recordId, to }); return okWith("regroup"); },
    completeItem: async (id) => { calls.complete.push(id); return okWith("complete"); },
    uncompleteItem: async (id) => { calls.uncomplete.push(id); return { ok: true }; },
  };
  return { port, calls };
}
const mounted: Array<{ root: Root; host: HTMLElement }> = [];
afterEach(() => {
  vi.useRealTimers();
  for (const { root, host } of mounted.splice(0)) { act(() => root.unmount()); host.remove(); }
  document.querySelectorAll(".bcm2-layer").forEach((el) => el.remove());
});
const goCalls: unknown[] = [];
function mount(port: TodayPort, source: typeof writable | typeof readonly = writable, prefs?: TodayPrefsStore): HTMLElement {
  const bag = createFakeStoreBag({ source });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(renderWithServices(bag.store, createFakeClock(), createElement(TodayView, prefs ? { port, prefs } : { port }), { go: (r) => { goCalls.push(r); } })));
  mounted.push({ root, host });
  return host;
}
function q<T extends Element = HTMLElement>(scope: ParentNode, sel: string): T {
  const el = scope.querySelector<T>(sel);
  if (!el) throw new Error(`not found: ${sel}`);
  return el;
}
const card = (host: HTMLElement, b: string): HTMLElement => q(host, `section.bcm2-today-card[data-bucket="${b}"]`);
function drop(target: HTMLElement, id: string): void {
  const ev = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: { types: ["text/bcm2-item"], dropEffect: "move", getData: (t: string) => (t === "text/bcm2-item" ? id : ""), setData: () => {} } });
  act(() => { target.dispatchEvent(ev); });
}
async function flush(): Promise<void> {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function microtasks(): Promise<void> {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
}
const toastText = (): string | null | undefined => document.querySelector(".bcm2-layer .bcm2-toast > span")?.textContent;

describe("TodayView 铅笔跳转", () => {
  it("例行跳例行页定位动作，日常跳日常页定位记录；只读也可跳", () => {
    goCalls.length = 0;
    const host = mount(fakePort().port, readonly);
    const pen = q<HTMLButtonElement>(host, 'article.bcm2-row[data-kind="routine"] button[data-role="edit"]');
    expect(pen.getAttribute("aria-label")).toBe("去例行页编辑");
    expect(pen.disabled).toBe(false);
    act(() => { pen.click(); });
    act(() => { q<HTMLButtonElement>(host, '.bcm2-today-done-fixed article.bcm2-row[data-kind="daily"] button[data-role="edit"]').click(); });
    expect(goCalls).toEqual([{ view: "routine", focus: "a1" }, { view: "daily", focus: "d1" }]);
  });
});

describe("TodayView 接 TodayPort", () => {
  it("四卡与分组", () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    expect(calls.load[0]).toEqual({ who: "all", primary: null, priority: false });
    expect(q(card(host, "today"), ".bcm2-today-card-head .bcm2-count").textContent).toBe("2");
    const names = Array.from(card(host, "today").querySelectorAll(".bcm2-today-group-name")).map((el) => el.textContent);
    expect(names).toEqual(["工作 › 甲公司", "工作 › 乙公司"]);
    expect(card(host, "today").querySelector('article.bcm2-row[data-record-id="r1"]')).not.toBeNull();
    expect(card(host, "tomorrow").querySelector('[data-record-id="r2"]')).not.toBeNull();
    expect(q(card(host, "overdue"), "p.bcm2-today-empty").textContent).toBe("暂无");
    const wrap = q(card(host, "today"), 'article.bcm2-row[data-record-id="r1"]').closest<HTMLElement>(".bcm2-row-wrap")!;
    expect(wrap.querySelector('.bcm2-today-row-tools button[data-role="drag"]')).not.toBeNull();
  });

  it("底部与已完成", () => {
    const { port } = fakePort();
    const host = mount(port);
    const routine = q(host, '.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]');
    const zone = q(routine, "span.bcm2-row-zone");
    expect(q(zone, ".bcm2-row-zone-name").textContent).toBe("巴西");
    expect(zone.getAttribute("title")).toBe("巴西");
    expect(zone.parentElement).toBe(routine);
    expect(host.querySelector('.bcm2-today-bottom-body article.bcm2-row[data-kind="daily"]')).toBeNull();
    expect(q(host, "button.bcm2-today-bottom-toggle .bcm2-count").textContent).toBe("1");
    const fixedDone = q(host, 'section.bcm2-today-done > section.bcm2-group.bcm2-today-done-fixed[data-day="2026-01-05"]');
    expect(q(fixedDone, ".bcm2-group-name").textContent).toBe("今天已打卡");
    const daily = q(fixedDone, 'article.bcm2-row[data-kind="daily"]');
    expect(daily.getAttribute("data-mark")).toBe("done");
    expect(daily.querySelector('button[data-role="skip"]')).toBeNull();
    expect(fixedDone.querySelectorAll('button[data-role="skip"]').length).toBe(0);
    expect(q(host, '.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]').querySelector('button[data-role="skip"]')).not.toBeNull();
    const doneGroup = q(host, 'section.bcm2-today-done > section.bcm2-group[data-day="2026-01-04"]');
    expect(doneGroup.querySelector('article.bcm2-row[data-record-id="r9"]')).not.toBeNull();
  });

  it("筛选", () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    expect(q(host, '[data-role="who"] [data-value="mine"] .bcm2-count').textContent).toBe("2");
    act(() => { q<HTMLButtonElement>(host, '[data-role="who"] [data-value="mine"]').click(); });
    expect(calls.load[calls.load.length - 1]).toEqual({ who: "mine", primary: null, priority: false });
  });

  it("已逾期拒收", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    drop(card(host, "overdue"), "r1");
    await flush();
    expect(calls.reschedule).toEqual([]);
    expect(calls.regroup).toEqual([]);
    expect(toastText()).toBeUndefined();
  });

  it("拖到明天改期 + 撤销", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    drop(card(host, "tomorrow"), "r1");
    await flush();
    expect(calls.reschedule).toEqual([{ recordId: "r1", to: "tomorrow" }]);
    expect(toastText()).toBe("已改到明天");
    act(() => q<HTMLButtonElement>(document, ".bcm2-toast-undo").click());
    await flush();
    expect(calls.undo).toEqual(["reschedule"]);
  });

  it("同卡换组", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    drop(q(card(host, "today"), 'section.bcm2-today-group[data-secondary="乙公司"]'), "r1");
    await flush();
    expect(calls.regroup).toEqual([{ recordId: "r1", to: { caseId: null, primary: "工作", secondary: "乙公司" } }]);
    expect(calls.reschedule).toEqual([]);
    expect(toastText()).toBe("已改分组");
  });

  it("跨卡换组", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    drop(q(card(host, "tomorrow"), "section.bcm2-today-group"), "r1");
    await flush();
    expect(calls.reschedule).toEqual([{ recordId: "r1", to: "tomorrow", move: { caseId: null, primary: "工作", secondary: "乙公司" } }]);
    expect(toastText()).toBe("已改到明天并改分组");
  });

  it("原位不动", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    drop(q(card(host, "today"), 'section.bcm2-today-group[data-secondary="甲公司"]'), "r1");
    await flush();
    expect(calls.regroup).toEqual([]);
    expect(calls.reschedule).toEqual([]);
    expect(toastText()).toBeUndefined();
  });

  it("圆点 0.6 秒淡出后完成", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    vi.useFakeTimers();
    act(() => q<HTMLButtonElement>(host, 'article.bcm2-row[data-record-id="r1"] .bcm2-dot').click());
    expect(q(host, 'article.bcm2-row[data-record-id="r1"]').getAttribute("data-state")).toBe("leaving");
    expect(calls.complete).toEqual([]);
    act(() => { vi.advanceTimersByTime(599); });
    expect(calls.complete).toEqual([]);
    act(() => { vi.advanceTimersByTime(1); });
    await microtasks();
    expect(calls.complete).toEqual(["r1"]);
    expect(toastText()).toBe("已完成「甲公司申报」");
  });

  it("打卡今天 + 撤销", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    const routine = q(host, '.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]');
    act(() => q<HTMLButtonElement>(routine, ".bcm2-dot").click());
    await flush();
    expect(calls.check).toEqual([{ kind: "routine", recordId: "rt1", actId: "a1" }]);
    expect(toastText()).toBe("已打卡今天「甲公司周会」");
    expect(host.querySelector('.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]')).toBeNull();
    expect(q(host, '.bcm2-today-done-fixed article.bcm2-row[data-kind="routine"]').getAttribute("data-mark")).toBe("done");
    act(() => q<HTMLButtonElement>(document, ".bcm2-toast-undo").click());
    await flush();
    expect(calls.undo).toEqual(["check"]);
    expect(host.querySelector('.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]')).not.toBeNull();
    const daily = q(host, '.bcm2-today-done-fixed article.bcm2-row[data-kind="daily"]');
    act(() => q<HTMLButtonElement>(daily, ".bcm2-dot").click());
    await flush();
    expect(calls.uncheck).toEqual([{ kind: "daily", recordId: "d1", actId: null }]);
    expect(toastText()).toBe("已撤销打卡「乙公司日报」");
    expect(calls.check.length).toBe(1);
    expect(q(host, '.bcm2-today-bottom-body article.bcm2-row[data-kind="daily"]').hasAttribute("data-mark")).toBe(false);
  });

  it("跳过今天", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    const routine = q(host, '.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]');
    act(() => q<HTMLButtonElement>(routine, 'button[data-role="skip"]').click());
    await flush();
    expect(calls.skip).toEqual([{ kind: "routine", recordId: "rt1", actId: "a1" }]);
    expect(toastText()).toBe("已跳过今天「甲公司周会」");
    expect(q(document, ".bcm2-layer .bcm2-toast").getAttribute("data-kind")).toBe("deleted");
  });

  it("已完成撤销", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    act(() => q<HTMLButtonElement>(host, 'section.bcm2-today-done article.bcm2-row[data-record-id="r9"] .bcm2-dot').click());
    await flush();
    expect(calls.uncomplete).toEqual(["r9"]);
    expect(toastText()).toBe("已撤销完成");
  });

  it("只读", async () => {
    const { port, calls } = fakePort();
    const host = mount(port, readonly);
    expect(q<HTMLButtonElement>(host, 'article.bcm2-row[data-record-id="r1"] .bcm2-dot').disabled).toBe(true);
    const routine = q(host, '.bcm2-today-bottom-body article.bcm2-row[data-kind="routine"]');
    expect(q<HTMLButtonElement>(routine, ".bcm2-dot").disabled).toBe(true);
    expect(q<HTMLButtonElement>(routine, 'button[data-role="skip"]').disabled).toBe(true);
    expect(q<HTMLButtonElement>(host, 'button[data-role="new-item"]').disabled).toBe(true);
    expect(q<HTMLButtonElement>(q(host, 'article.bcm2-row[data-record-id="r1"]').closest<HTMLElement>(".bcm2-row-wrap")!, '.bcm2-today-row-tools button[data-role="edit"]').disabled).toBe(true);
    expect(host.querySelector('.bcm2-today-row-tools button[data-role="drag"]')).toBeNull();
    drop(card(host, "today"), "r2");
    await flush();
    expect(calls.reschedule).toEqual([]);
  });

  it("拖动源行标记 data-dragging", () => {
    const { port } = fakePort();
    const host = mount(port);
    const row = q(card(host, "today"), 'article.bcm2-row[data-record-id="r1"]');
    const other = q(card(host, "today"), 'article.bcm2-row[data-record-id="r3"]');
    const handle = q<HTMLButtonElement>(row.closest<HTMLElement>(".bcm2-row-wrap")!, '.bcm2-today-row-tools button[data-role="drag"]');
    expect(row.hasAttribute("data-dragging")).toBe(false);
    const start = new Event("dragstart", { bubbles: true, cancelable: true });
    Object.defineProperty(start, "dataTransfer", { value: { types: [], effectAllowed: "all", setData: () => {}, getData: () => "" } });
    act(() => { handle.dispatchEvent(start); });
    expect(row.getAttribute("data-dragging")).toBe("source");
    expect(other.hasAttribute("data-dragging")).toBe(false);
    expect(host.querySelectorAll('[data-dragging="source"]').length).toBe(1);
    const end = new Event("dragend", { bubbles: true, cancelable: true });
    Object.defineProperty(end, "dataTransfer", { value: { types: [], dropEffect: "none", setData: () => {}, getData: () => "" } });
    act(() => { handle.dispatchEvent(end); });
    expect(row.hasAttribute("data-dragging")).toBe(false);
    expect(host.querySelectorAll("[data-dragging]").length).toBe(0);
  });

  it("全部区：无完成时间预期", () => {
    const { port } = fakePort();
    const host = mount(port);
    const sec = q(host, "section.bcm2-today-undated");
    expect(q(sec, ".bcm2-today-card-title").textContent).toBe("全部（无完成时间预期）");
    expect(q(sec, ".bcm2-today-card-head .bcm2-count").textContent).toBe("1");
    expect(q(sec, ".bcm2-today-group-name").textContent).toBe("工作 › 甲公司");
    const wrap = q(sec, 'article.bcm2-row[data-record-id="r0"]').closest<HTMLElement>(".bcm2-row-wrap")!;
    expect(wrap.querySelector('.bcm2-today-row-tools button[data-role="edit"]')).not.toBeNull();
    expect(wrap.querySelector('button[data-role="drag"]')).toBeNull();
    expect(host.querySelectorAll('.bcm2-today-cards [data-record-id="r0"]').length).toBe(0);
  });

  it("未完事项不能拖到别的二级：拖放时就拒，落下给提示条", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    const handle = q<HTMLButtonElement>(q(card(host, "today"), 'article.bcm2-row[data-record-id="r3"]').closest<HTMLElement>(".bcm2-row-wrap")!, 'button[data-role="drag"]');
    const fire = (el: HTMLElement, type: string, types: string[]): void => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "dataTransfer", { value: { types, effectAllowed: "all", dropEffect: "none", setData: () => {}, getData: () => "" } });
      act(() => { el.dispatchEvent(ev); });
    };
    const other = q(card(host, "today"), 'section.bcm2-today-group[data-secondary="甲公司"]');
    const same = q(card(host, "tomorrow"), 'section.bcm2-today-group[data-secondary="乙公司"]');
    fire(handle, "dragstart", []);
    fire(other, "dragover", ["text/bcm2-item"]);
    expect(other.getAttribute("data-drop")).toBe("deny");
    fire(same, "dragover", ["text/bcm2-item"]);
    expect(same.getAttribute("data-drop")).toBe("over");
    drop(other, "r3");
    await flush();
    expect(calls.regroup).toEqual([]);
    expect(calls.reschedule).toEqual([]);
    fire(handle, "dragend", []);
    drop(other, "r3");
    await flush();
    expect(calls.regroup).toEqual([]);
    expect(toastText()).toBe("未完事项要挂大事项，不能拖到别的二级");
  });

  it("同二级跨卡只改期，不带 move", async () => {
    const { port, calls } = fakePort();
    const host = mount(port);
    drop(q(card(host, "tomorrow"), 'section.bcm2-today-group[data-secondary="乙公司"]'), "r3");
    await flush();
    expect(calls.reschedule).toEqual([{ recordId: "r3", to: "tomorrow" }]);
    expect(calls.regroup).toEqual([]);
    expect(toastText()).toBe("已改到明天");
  });

  it("偏好：初值取自偏好，改筛选、展开底部都写回", () => {
    const { port, calls } = fakePort();
    let cur: TodayPrefs = { primary: null, priority: false, who: "mine", bottomOpen: false };
    const sets: Array<Partial<TodayPrefs>> = [];
    const prefs: TodayPrefsStore = { get: () => cur, set: (p) => { sets.push(p); cur = { ...cur, ...p }; return cur; } };
    const host = mount(port, writable, prefs);
    expect(calls.load[0]).toEqual({ who: "mine", primary: null, priority: false });
    const toggle = q<HTMLButtonElement>(host, "button.bcm2-today-bottom-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(q(host, ".bcm2-today-bottom-body").hidden).toBe(true);
    act(() => { q<HTMLButtonElement>(host, '[data-role="who"] [data-value="all"]').click(); });
    expect(calls.load[calls.load.length - 1]).toEqual({ who: "all", primary: null, priority: false });
    act(() => { toggle.click(); });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(q(host, ".bcm2-today-bottom-body").hidden).toBe(false);
    expect(sets).toEqual([{ who: "all" }, { bottomOpen: true }]);
  });

  it("拒收悬停：禁止光标与一行原因，离开 / 结束拖动即去掉", () => {
    const { port } = fakePort();
    const host = mount(port);
    const fire = (el: HTMLElement, type: string, types: string[], extra: Record<string, unknown> = {}): { dropEffect: string } => {
      const dt = { types, effectAllowed: "all", dropEffect: "move", setData: () => {}, getData: () => "" };
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "dataTransfer", { value: dt });
      for (const [k, v] of Object.entries(extra)) Object.defineProperty(ev, k, { value: v });
      act(() => { el.dispatchEvent(ev); });
      return dt;
    };
    const overdue = card(host, "overdue");
    expect(fire(overdue, "dragover", ["text/bcm2-item"]).dropEffect).toBe("none");
    expect(overdue.getAttribute("data-drop")).toBe("deny");
    expect(q(overdue, "span.bcm2-drop-hint").textContent).toBe("不能拖进「已逾期」");
    expect(q(overdue, "span.bcm2-drop-hint").getAttribute("title")).toBe("overdue_drop");
    fire(overdue, "dragleave", ["text/bcm2-item"], { relatedTarget: null });
    expect(overdue.querySelector("span.bcm2-drop-hint")).toBeNull();
    expect(overdue.hasAttribute("data-drop")).toBe(false);

    const handle = q<HTMLButtonElement>(q(card(host, "today"), 'article.bcm2-row[data-record-id="r3"]').closest<HTMLElement>(".bcm2-row-wrap")!, 'button[data-role="drag"]');
    fire(handle, "dragstart", []);
    const other = q(card(host, "today"), 'section.bcm2-today-group[data-secondary="甲公司"]');
    expect(fire(other, "dragover", ["text/bcm2-item"]).dropEffect).toBe("none");
    expect(other.querySelectorAll("span.bcm2-drop-hint").length).toBe(1);
    expect(q(other, "span.bcm2-drop-hint").textContent).toBe("要挂大事项，不能跨二级");
    expect(q(other, "span.bcm2-drop-hint").getAttribute("title")).toBe("未完事项要挂大事项，不能拖到别的二级");
    const same = q(card(host, "tomorrow"), 'section.bcm2-today-group[data-secondary="乙公司"]');
    expect(fire(same, "dragover", ["text/bcm2-item"]).dropEffect).toBe("move");
    expect(same.querySelector("span.bcm2-drop-hint")).toBeNull();
    fire(handle, "dragend", []);
    expect(other.querySelector("span.bcm2-drop-hint")).toBeNull();
    expect(other.hasAttribute("data-drop")).toBe(false);
    expect(host.querySelectorAll("span.bcm2-drop-hint").length).toBe(0);
  });

  it("新建入口", () => {
    const { port } = fakePort();
    const host = mount(port);
    const btn = q<HTMLButtonElement>(host, 'button[data-role="new-item"]');
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(host.querySelector("section.bcm2-form")).toBeNull();
    act(() => { btn.click(); });
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelector("section.bcm2-form")).not.toBeNull();
  });
});
