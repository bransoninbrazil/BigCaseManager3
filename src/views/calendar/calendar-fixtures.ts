import type { Options } from "../../modules/store/contract";
import type { FixedRef, TodayWrite } from "../today/today-port";
import type { CalendarDayListVM, CalendarDayVM, CalendarEntryVM, CalendarFixedVM, CalendarMoveRef, CalendarPort, CalendarQuery, CalendarRoutineVM, CalendarWho } from "./calendar-port";
import { emptyOptions } from "../shared/testing";

export function entry(p: Partial<CalendarEntryVM> & { key: string; title: string }): CalendarEntryVM {
  return {
    source: "item",
    recordId: p.key,
    colorKey: "work",
    due: "2026-01-10",
    done: false,
    draggable: true,
    ...p,
  };
}

export function routine(p: Partial<CalendarRoutineVM> & { rowId: string; title: string }): CalendarRoutineVM {
  return {
    recordId: p.rowId,
    actId: "a1",
    rule: "每周一",
    time: "09:00",
    zone: null,
    startDay: "2026-01-01",
    owners: ["张三"],
    ...p,
  };
}

export function fixed(p: Partial<CalendarFixedVM> & { rowId: string; title: string }): CalendarFixedVM {
  return {
    kind: "routine",
    recordId: p.rowId,
    actId: "a1",
    primary: "工作",
    secondary: "甲公司",
    colorKey: "",
    owners: [],
    time: null,
    zone: null,
    mark: null,
    rule: "每天",
    startDay: null,
    ...p,
  };
}

export function emptyList(day: string): CalendarDayListVM {
  return {
    day,
    open: { items: [], fixed: [] },
    done: { items: [], fixed: [] },
  };
}

export interface FakeCalendarPort extends CalendarPort {
  calls: { load: CalendarQuery[]; loadDay: { day: string; who: CalendarWho }[]; move: { ref: CalendarMoveRef; day: string }[]; check: FixedRef[]; skip: FixedRef[] };
  emit(): void;
}

export function createFakeCalendarPort(o?: {
  days?: readonly CalendarDayVM[];
  list?: (day: string) => CalendarDayListVM;
  ready?: boolean;
  options?: Options;
  /** 依次用掉；用完后一律 { ok: true }。 */
  moveReplies?: TodayWrite[];
}): FakeCalendarPort {
  const calls: FakeCalendarPort["calls"] = { load: [], loadDay: [], move: [], check: [], skip: [] };
  const listeners = new Set<() => void>();
  const replies: TodayWrite[] = [...(o?.moveReplies ?? [])];
  const days = o?.days ?? [];
  const options = o?.options ?? emptyOptions();
  const ready = o?.ready ?? true;
  const list = o?.list ?? emptyList;

  return {
    calls,
    load(q: CalendarQuery) {
      calls.load.push(q);
      return { from: q.from, to: q.to, days, options, revision: 1, ready };
    },
    loadDay(day: string, who: CalendarWho) {
      calls.loadDay.push({ day, who });
      return list(day);
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    emit() {
      for (const l of listeners) l();
    },
    moveToDay(ref: CalendarMoveRef, day: string) {
      calls.move.push({ ref, day });
      const reply = replies.shift() ?? { ok: true };
      return Promise.resolve(reply);
    },
    checkToday(ref: FixedRef) {
      calls.check.push(ref);
      return Promise.resolve({ ok: true });
    },
    skipToday(ref: FixedRef) {
      calls.skip.push(ref);
      return Promise.resolve({ ok: true });
    },
    uncheckToday() {
      return Promise.resolve({ ok: true });
    },
    completeItem() {
      return Promise.resolve({ ok: true });
    },
    uncompleteItem() {
      return Promise.resolve({ ok: true });
    },
    deleteItem() {
      return Promise.resolve({ ok: true });
    },
  };
}
