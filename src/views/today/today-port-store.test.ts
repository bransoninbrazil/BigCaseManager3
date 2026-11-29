import { describe, it, expect } from "vitest";
import type { ApplyResult, Op, QuerySpec, Store, TodayResult } from "../../modules/store/contract";
import { createFakeStoreBag, emptyOptions, itemRow } from "../shared/testing";
import { createStoreTodayPort } from "./today-port-store";

const FILTER = { who: "all" as const, primary: null, priority: false };
const fixedRow = {
  rowId: "rt1#a1", kind: "routine" as const, recordId: "rt1", actId: "a1", title: "甲公司周会", primary: "工作", secondary: "甲公司",
  colorKey: "", owners: ["张三"], time: "09:00", zone: "巴西", mark: null, revision: 3,
};
const r1 = itemRow({ recordId: "r1", work: "甲公司申报", primary: "工作", secondary: "甲公司" });
const r9 = { ...itemRow({ recordId: "r9", work: "乙公司归档", status: "完成" }), doneAt: null, temp: false, undoable: true };
const result: TodayResult = {
  view: "today",
  day: "2026-01-05",
  cards: [
    { bucket: "overdue", count: 0, groups: [] },
    { bucket: "today", count: 1, groups: [{ key: "工作/甲公司", primary: "工作", secondary: "甲公司", colorKey: "", rows: [r1] }] },
    { bucket: "tomorrow", count: 0, groups: [] },
    { bucket: "dayAfter", count: 0, groups: [] },
  ],
  undated: { groups: [], count: 0 },
  fixed: [fixedRow],
  done: [
    { day: "2026-01-05", rows: [{ ...fixedRow, rowId: "d1", kind: "daily", recordId: "d1", actId: null, title: "乙公司日报", doneAt: "2026-01-05T21:00:00.000+08:00", undoable: true, temp: false }] },
    { day: "2026-01-04", rows: [{ ...r9, kind: "item" }] },
  ],
  counts: { visible: 1, who: { mine: 1, others: 0, all: 1 }, undated: 0, fixed: 1, done: 2, botsHidden: 0 },
  options: emptyOptions({ primaries: ["工作"] }),
  revision: 7,
};
const PREV = { primary: "工作", secondary: "甲公司", caseId: null, due: "2026-01-06T09:00:00.000+08:00" };
const OK: ApplyResult = { ok: true, revision: 8, changed: [] };

function setup(today: TodayResult | null, reply: (op: Op) => ApplyResult = () => OK) {
  const ops: Op[] = [];
  const specs: QuerySpec[] = [];
  const bag = createFakeStoreBag({ applyOp: async (op) => { ops.push(op); return reply(op); } });
  const store: Store = {
    ...bag.store,
    query: ((spec: QuerySpec) => {
      specs.push(spec);
      return spec.view === "today" && today ? today : bag.store.query(spec as never);
    }) as Store["query"],
  };
  const port = createStoreTodayPort(store, (e) => `文案:${e.code}`);
  return { port, ops, specs, bag };
}

describe("createStoreTodayPort", () => {
  it("load：查 view today，打卡行拆进 fixedDone，fixed 去掉 revision", () => {
    const { port, specs } = setup(result);
    const vm = port.load({ who: "mine", primary: "工作", priority: true });
    expect(specs[0]).toEqual({ view: "today", who: "mine", primary: "工作", priority: true });
    expect(vm.day).toBe("2026-01-05");
    expect(vm.cards.map((c) => c.bucket)).toEqual(["overdue", "today", "tomorrow", "dayAfter"]);
    expect(vm.fixed).toEqual([{ rowId: "rt1#a1", kind: "routine", recordId: "rt1", actId: "a1", title: "甲公司周会", primary: "工作", secondary: "甲公司", colorKey: "", owners: ["张三"], time: "09:00", zone: "巴西", mark: null }]);
    expect(vm.fixedDone).toEqual([{ rowId: "d1", kind: "daily", recordId: "d1", actId: null, title: "乙公司日报", primary: "工作", secondary: "甲公司", colorKey: "", owners: ["张三"], time: "09:00", zone: "巴西", mark: "done" }]);
    expect(vm.done).toEqual([{ day: "2026-01-04", rows: [r9] }]);
    expect(vm.undated).toEqual({ groups: [], count: 0 });
    expect(vm.counts.undated).toBe(0);
    expect(vm.revision).toBe(7);
  });

  it("store 还不认 today 时给空 VM（四张空卡）", () => {
    const { port } = setup(null);
    const vm = port.load(FILTER);
    expect(vm.cards).toEqual([
      { bucket: "overdue", count: 0, groups: [] },
      { bucket: "today", count: 0, groups: [] },
      { bucket: "tomorrow", count: 0, groups: [] },
      { bucket: "dayAfter", count: 0, groups: [] },
    ]);
    expect(vm.undated).toEqual({ groups: [], count: 0 });
    expect(vm.fixed).toEqual([]);
    expect(vm.fixedDone).toEqual([]);
    expect(vm.done).toEqual([]);
    expect(vm.counts).toEqual({ visible: 0, who: { mine: 0, others: 0, all: 0 }, undated: 0, fixed: 0, done: 0, botsHidden: 0 });
  });

  it("打卡 / 跳过 / 撤销打卡：day.* 带最新 revision，撤销各自对应", async () => {
    const { port, ops } = setup(result);
    port.load(FILTER);
    const ref = { kind: "routine" as const, recordId: "rt1", actId: "a1" };
    const dayRef = { table: "routine", recordId: "rt1", actId: "a1" };
    const c = await port.checkToday(ref);
    expect(ops[0]).toEqual({ kind: "day.check", ref: dayRef, expectRevision: 7 });
    if (!c.ok || !c.undo) throw new Error("check 应成功且可撤销");
    const cu = await c.undo();
    expect(ops[1]).toEqual({ kind: "day.undo", ref: dayRef, mark: "done", expectRevision: 7 });
    expect(cu.ok && cu.undo).toBeFalsy();
    const s = await port.skipToday(ref);
    expect(ops[2]).toEqual({ kind: "day.skip", ref: dayRef, expectRevision: 7 });
    if (!s.ok || !s.undo) throw new Error("skip 应成功且可撤销");
    await s.undo();
    expect(ops[3]).toEqual({ kind: "day.undo", ref: dayRef, mark: "skip", expectRevision: 7 });
    const u = await port.uncheckToday({ kind: "daily", recordId: "d1", actId: null });
    expect(ops[4]).toEqual({ kind: "day.undo", ref: { table: "daily", recordId: "d1", actId: null }, mark: "done", expectRevision: 7 });
    if (!u.ok || !u.undo) throw new Error("uncheck 应成功且可撤销");
    await u.undo();
    expect(ops[5]).toEqual({ kind: "day.check", ref: { table: "daily", recordId: "d1", actId: null }, expectRevision: 7 });
  });

  it("改期：撤销按 previous 走 postpone / update due:null / move", async () => {
    let prev: typeof PREV | { primary: string; secondary: string; caseId: string | null; due: null } = PREV;
    const { port, ops } = setup(result, () => ({ ...OK, previous: prev }));
    port.load(FILTER);
    const a = await port.reschedule("r1", "tomorrow");
    expect(ops[0]).toEqual({ kind: "item.reschedule", ref: { recordId: "r1" }, to: "tomorrow", expectRevision: 7 });
    expect("move" in (ops[0] as object)).toBe(false);
    if (!a.ok || !a.undo) throw new Error("应可撤销");
    await a.undo();
    expect(ops[1]).toEqual({ kind: "item.postpone", ref: { recordId: "r1" }, due: PREV.due, expectRevision: 7 });
    prev = { ...PREV, due: null };
    const b = await port.reschedule("r1", "today");
    if (!b.ok || !b.undo) throw new Error("应可撤销");
    await b.undo();
    expect(ops[3]).toEqual({ kind: "item.update", ref: { recordId: "r1" }, patch: { due: null }, expectRevision: 7 });
    prev = PREV;
    const move = { caseId: null, primary: "工作", secondary: "乙公司" };
    const c = await port.reschedule("r1", "dayAfter", move);
    expect(ops[4]).toEqual({ kind: "item.reschedule", ref: { recordId: "r1" }, to: "dayAfter", move, expectRevision: 7 });
    if (!c.ok || !c.undo) throw new Error("应可撤销");
    await c.undo();
    expect(ops[5]).toEqual({ kind: "item.move", ref: { recordId: "r1" }, to: { caseId: null, primary: "工作", secondary: "甲公司" }, due: PREV.due, expectRevision: 7 });
  });

  it("改分组走 item.move，撤销用 previous；没有 previous 不给撤销", async () => {
    let withPrev = true;
    const { port, ops } = setup(result, () => (withPrev ? { ...OK, previous: PREV } : OK));
    port.load(FILTER);
    const to = { caseId: null, primary: "工作", secondary: "乙公司" };
    const a = await port.regroup("r1", to);
    expect(ops[0]).toEqual({ kind: "item.move", ref: { recordId: "r1" }, to, expectRevision: 7 });
    if (!a.ok || !a.undo) throw new Error("应可撤销");
    await a.undo();
    expect(ops[1]).toEqual({ kind: "item.move", ref: { recordId: "r1" }, to: { caseId: null, primary: "工作", secondary: "甲公司" }, due: PREV.due, expectRevision: 7 });
    withPrev = false;
    const b = await port.regroup("r1", to);
    expect(b).toEqual({ ok: true });
  });

  it("完成 / 撤销完成", async () => {
    const { port, ops } = setup(result);
    port.load(FILTER);
    const a = await port.completeItem("r1");
    expect(ops[0]).toEqual({ kind: "item.complete", ref: { recordId: "r1" }, expectRevision: 7 });
    if (!a.ok || !a.undo) throw new Error("应可撤销");
    await a.undo();
    expect(ops[1]).toEqual({ kind: "item.uncomplete", ref: { recordId: "r1" }, expectRevision: 7 });
    await port.uncompleteItem("r9");
    expect(ops[2]).toEqual({ kind: "item.uncomplete", ref: { recordId: "r9" }, expectRevision: 7 });
  });

  it("失败换成中文文案，不带撤销", async () => {
    const { port } = setup(result, () => ({ ok: false, error: { code: "overdue_drop" } }));
    port.load(FILTER);
    expect(await port.reschedule("r1", "today")).toEqual({ ok: false, message: "文案:overdue_drop" });
    expect(await port.regroup("r1", { caseId: null, primary: "个人", secondary: "" })).toEqual({ ok: false, message: "文案:overdue_drop" });
  });

  it("subscribe 转发 store 事件，退订后不再收到", () => {
    const { port, bag } = setup(result);
    let n = 0;
    const off = port.subscribe(() => { n += 1; });
    bag.emit();
    expect(n).toBe(1);
    off();
    bag.emit();
    expect(n).toBe(1);
  });
});
