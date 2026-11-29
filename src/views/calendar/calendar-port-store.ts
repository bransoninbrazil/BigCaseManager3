import type { Store, Op, ApplyResult } from "../../modules/store/contract";
import type { TimezonePort } from "../../modules/timezone/contract";
import type { ErrorTextCode } from "../shared/services";
import type { FixedRef, TodayWrite } from "../today/today-port";
import type { CalendarDayListVM, CalendarMoveRef, CalendarPort, CalendarQuery, CalendarRangeVM, CalendarWho } from "./calendar-port";
import { movedDue } from "./calendar-layout";
import { mapCalendarCells, mapCalendarList } from "./calendar-map";

export const MOVE_TIME_FAILED = "原时刻换算失败，未改期";
/** 数据层 item.postpone / daily.postpone 接受 due: null（A data-api-005 ②）：原无日期的拖动撤销回写 null。 */
export const POSTPONE_CLEARS_DUE: boolean = true;

type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

export function createStoreCalendarPort(
  store: Store,
  clock: TimezonePort,
  errorText: (e: { code: ErrorTextCode }) => string,
): CalendarPort {
  let revision = 0;

  function run(op: OpInput): Promise<ApplyResult> {
    return store.apply({ ...op, expectRevision: revision } as Op);
  }

  function toWrite(res: ApplyResult, undo?: () => Promise<TodayWrite>): TodayWrite {
    if (res.ok) {
      return undo ? { ok: true, undo } : { ok: true };
    }
    return { ok: false, message: errorText(res.error) };
  }

  function toDayRef(ref: FixedRef) {
    return { table: ref.kind, recordId: ref.recordId, actId: ref.actId };
  }

  function load(q: CalendarQuery): CalendarRangeVM {
    const r = store.query({ view: "calendar", who: q.who, mode: q.mode ?? "month", anchor: q.anchor ?? q.from });
    if (r.view !== "calendar") {
      const o = store.query({ view: "options" });
      revision = o.revision;
      return { from: q.from, to: q.to, days: [], options: o.options, revision: o.revision, ready: false };
    }
    revision = r.revision;
    return {
      from: r.range.start,
      to: r.range.end,
      days: mapCalendarCells(r.cells),
      options: r.options,
      revision: r.revision,
      ready: true,
    };
  }

  function loadDay(day: string, who: CalendarWho): CalendarDayListVM {
    const base = { view: "calendar", who, mode: "week", anchor: day, selected: day } as const;
    const both = store.query({ ...base, list: "both" });
    if (both.view !== "calendar") {
      return { day, open: { items: [], fixed: [] }, done: { items: [], fixed: [] } };
    }
    revision = both.revision;
    return mapCalendarList(both.selected);
  }

  function subscribe(listener: () => void): () => void {
    return store.subscribe(() => listener());
  }

  async function moveToDay(ref: CalendarMoveRef, day: string): Promise<TodayWrite> {
    const m = movedDue(ref.due, day, clock);
    if (!m.ok) {
      return { ok: false, message: MOVE_TIME_FAILED };
    }
    if (m.due === ref.due) {
      return { ok: true };
    }
    const kind = ref.source === "daily" ? "daily.postpone" : "item.postpone";
    const res = await run({ kind, ref: { recordId: ref.recordId }, due: m.due });
    if (!res.ok) {
      return toWrite(res);
    }
    // A 0.0.5：postpone 接受 due:null，undo 一律回写 previous.due（null 即清回无日期）。
    const prev = res.previous !== undefined ? res.previous.due : ref.due;
    return toWrite(res, () => run({ kind, ref: { recordId: ref.recordId }, due: prev }).then((r) => toWrite(r)));
  }

  async function checkToday(ref: FixedRef): Promise<TodayWrite> {
    const res = await run({ kind: "day.check", ref: toDayRef(ref) });
    return toWrite(res, () => run({ kind: "day.undo", ref: toDayRef(ref), mark: "done" }).then((r) => toWrite(r)));
  }

  async function skipToday(ref: FixedRef): Promise<TodayWrite> {
    const res = await run({ kind: "day.skip", ref: toDayRef(ref) });
    return toWrite(res, () => run({ kind: "day.undo", ref: toDayRef(ref), mark: "skip" }).then((r) => toWrite(r)));
  }

  async function uncheckToday(ref: FixedRef): Promise<TodayWrite> {
    const res = await run({ kind: "day.undo", ref: toDayRef(ref), mark: "done" });
    return toWrite(res, () => run({ kind: "day.check", ref: toDayRef(ref) }).then((r) => toWrite(r)));
  }

  async function completeItem(recordId: string): Promise<TodayWrite> {
    const res = await run({ kind: "item.complete", ref: { recordId } });
    return toWrite(res, () => run({ kind: "item.uncomplete", ref: { recordId } }).then((r) => toWrite(r)));
  }

  async function uncompleteItem(recordId: string): Promise<TodayWrite> {
    const res = await run({ kind: "item.uncomplete", ref: { recordId } });
    return toWrite(res, () => run({ kind: "item.complete", ref: { recordId } }).then((r) => toWrite(r)));
  }

  async function deleteItem(recordId: string): Promise<TodayWrite> {
    const res = await run({ kind: "item.delete", ref: { recordId } });
    if (!res.ok || res.trashId === undefined) {
      return toWrite(res);
    }
    const trashId = res.trashId;
    return toWrite(res, () => run({ kind: "trash.restore", trashId }).then((r) => toWrite(r)));
  }

  return {
    load,
    loadDay,
    subscribe,
    moveToDay,
    checkToday,
    skipToday,
    uncheckToday,
    completeItem,
    uncompleteItem,
    deleteItem,
  };
}
