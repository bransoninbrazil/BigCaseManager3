// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { CalendarResult, QuerySpec, Store } from "../../modules/store/contract";
import { PREFS_KEY } from "../flow/flow-state";
import { createFakeStoreBag, createRealClock, emptyOptions, itemRow } from "../shared/testing";
import { createStoreCalendarPort } from "./calendar-port-store";
import { createCalendarPrefs, viewPrefsCalendarStorage } from "./calendar-prefs";
import type { CalendarPrefs, CalendarPrefsStorage } from "./calendar-prefs";

function result(list: "open" | "done" | "both"): CalendarResult {
  return {
    view: "calendar", today: "2026-01-05", mode: "month", anchor: "2026-01",
    range: { start: "2025-12-28", end: "2026-01-31", days: [], weekCount: 5, weekStart: 7 },
    cells: [{ day: "2026-01-06", inMonth: true, routineDot: true, routineCount: 1,
      items: [{ recordId: "c1", kind: "大事项", title: "甲公司年审", primary: "工作", secondary: "", colorKey: "work", due: "2026-01-06T09:00:00+08:00", time: "09:00", done: false, owners: [], who: "mine", revision: 1 }],
      routines: [{ rowId: "r1#a1", recordId: "r1", actId: "a1", title: "乙公司周会", time: "18:00", zone: "America/Sao_Paulo", startDay: "2026-01-01", localDay: "2026-01-06", rule: { kind: "every" }, ruleText: "每周二", owners: ["负责人甲"], primary: "工作", secondary: "", colorKey: "work" }] }],
    selected: { day: "2026-01-06", list, items: [itemRow({ recordId: "i1", work: "甲公司申报" })], cases: [{ caseId: "c1", name: "甲公司年审", due: "2026-01-06", colorKey: "work" }],
      doneItems: [itemRow({ recordId: "i9", work: "丙公司归档" })], doneCases: [], doneFixed: [],
      fixed: [{ rowId: "d1", kind: "daily", recordId: "d1", actId: null, title: "乙公司日报", primary: "", secondary: "", colorKey: "", owners: [], time: null, zone: null, mark: null, revision: 1, checkable: false, ruleText: "每天", startDay: null, localDay: null }],
      nextTime: "18:00", counts: { open: 2, done: 3 } },
    counts: { visible: 1, who: { mine: 1, others: 0, all: 1 } }, options: emptyOptions(), revision: 7,
  } as unknown as CalendarResult;
}

function makeStore(): { store: Store; specs: QuerySpec[] } {
  const bag = createFakeStoreBag();
  const specs: QuerySpec[] = [];
  const store = {
    ...bag.store,
    query: ((s: QuerySpec) => {
      specs.push(s);
      return s.view === "calendar" ? result(s.list ?? "open") : bag.store.query(s);
    }) as Store["query"],
  };
  return { store, specs };
}

describe("createStoreCalendarPort", () => {
  it("load 映射日历结果", () => {
    const { store, specs } = makeStore();
    const port = createStoreCalendarPort(store, createRealClock(), (e) => e.code);
    const res = port.load({ from: "2025-12-28", to: "2026-01-31", who: "mine", mode: "month", anchor: "2026-01" });
    expect(specs[0]).toEqual({ view: "calendar", who: "mine", mode: "month", anchor: "2026-01" });
    expect(res.ready).toBe(true);
    expect(res.revision).toBe(7);
    expect(res.from).toBe("2025-12-28");
    expect(res.to).toBe("2026-01-31");
    expect(res.days[0]?.entries[0]).toEqual({
      key: "case:c1", source: "case", recordId: "c1", title: "甲公司年审", colorKey: "work",
      due: "2026-01-06T09:00:00+08:00", time: "09:00", done: false, draggable: true,
    });
    expect(res.days[0]?.routines[0]?.rule).toBe("每周二");
    expect(res.days[0]?.routines[0]?.zone).toBe("America/Sao_Paulo");
    expect(res.days[0]?.routines[0]?.localDay).toBe("2026-01-06");
  });

  it("loadDay 单次 list:both 查询并拆成未完成/已完成", () => {
    const { store, specs } = makeStore();
    const port = createStoreCalendarPort(store, createRealClock(), (e) => e.code);
    const res = port.loadDay("2026-01-06", "all");
    expect(specs).toEqual([
      { view: "calendar", who: "all", mode: "week", anchor: "2026-01-06", selected: "2026-01-06", list: "both" },
    ]);
    expect(res.counts).toEqual({ open: 2, done: 3 });
    expect(res.nextTime).toBe("18:00");
    expect(res.open.cases?.length).toBe(1);
    expect(res.open.items[0]?.recordId).toBe("i1");
    expect(res.done.items.map((r) => r.recordId)).toEqual(["i9"]);
    expect(res.open.fixed[0]?.localDay).toBeNull();
    const fixed = res.open.fixed[0];
    expect(fixed?.checkable).toBe(false);
    expect(fixed?.rule).toBe("每天");
    expect(fixed !== undefined && "ruleText" in fixed).toBe(false);
  });
});

describe("moveToDay 撤销", () => {
  it("原无日期的日常：undo 发 daily.postpone due:null", async () => {
    const bag = createFakeStoreBag();
    const ops: unknown[] = [];
    const store: Store = {
      ...bag.store,
      apply: ((op: unknown) => {
        ops.push(op);
        return Promise.resolve({ ok: true, revision: 2, changed: [], previous: { primary: "", secondary: "", caseId: null, due: null } });
      }) as Store["apply"],
    };
    const port = createStoreCalendarPort(store, createRealClock(), (e) => e.code);
    const w = await port.moveToDay({ source: "daily", recordId: "d1", due: null }, "2026-01-07");
    expect(w.ok).toBe(true);
    expect(w.ok && w.undo !== undefined).toBe(true);
    if (w.ok && w.undo !== undefined) await w.undo();
    expect(ops[1]).toMatchObject({ kind: "daily.postpone", ref: { recordId: "d1" }, due: null });
  });
});

describe("createCalendarPrefs", () => {
  it("读写偏好并保留 today 段", () => {
    let data: string | null = JSON.stringify({
      v: 1,
      today: { primary: "工作", priority: false, who: "mine", bottomOpen: true },
    });
    const keys: string[] = [];
    const mem: PrefsStorage = {
      load: (k) => (k === PREFS_KEY ? data : null),
      save: (k, d) => { keys.push(k); data = d; },
    };
    const prefs = createCalendarPrefs(viewPrefsCalendarStorage(mem));
    prefs.set({ mode: "week" });
    expect(keys).toEqual([PREFS_KEY]);
    const parsed = JSON.parse(data as string) as { calendar: CalendarPrefs; today: { primary: string } };
    expect(parsed.calendar).toEqual({ who: "all", scale: "max", mode: "week", bottomOpen: true });
    expect(parsed.today.primary).toBe("工作");
    expect(createCalendarPrefs(viewPrefsCalendarStorage(mem)).get().mode).toBe("week");
  });
});

type PrefsStorage = {
  load(key: string): string | null;
  save(key: string, data: string): void;
};

void (null as unknown as CalendarPrefsStorage);
void (null as unknown as CalendarPrefs);
