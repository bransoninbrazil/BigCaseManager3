import type {
  Store,
  TodaySpec,
  TodayResult,
  TodayFixedRow,
  DoneRow,
  Op,
  ApplyResult,
  MoveTarget,
  DayRef,
} from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type {
  TodayPort,
  TodayVM,
  TodayFixedVM,
  TodayWrite,
  FixedRef,
} from "./today-port";
import type { TodayFilter, TodayBucket } from "./today-layout";
import { TODAY_BUCKETS } from "./today-layout";

type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

function toFixedVM(row: TodayFixedRow): TodayFixedVM {
  return {
    rowId: row.rowId,
    kind: row.kind,
    recordId: row.recordId,
    actId: row.actId,
    title: row.title,
    primary: row.primary,
    secondary: row.secondary,
    colorKey: row.colorKey,
    owners: row.owners,
    time: row.time,
    zone: row.zone,
    mark: row.mark,
  };
}

function toDayRef(ref: FixedRef): DayRef {
  return { table: ref.kind, recordId: ref.recordId, actId: ref.actId };
}

export function createStoreTodayPort(
  store: Store,
  errorText: (e: { code: ErrorTextCode }) => string,
): TodayPort {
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

  function emptyVM(options: TodayVM["options"], rev: number): TodayVM {
    return {
      day: "",
      cards: TODAY_BUCKETS.map((b) => ({ bucket: b.key, count: 0, groups: [] })),
      undated: { groups: [], count: 0 },
      fixed: [],
      fixedDone: [],
      done: [],
      counts: {
        visible: 0,
        who: { mine: 0, others: 0, all: 0 },
        undated: 0,
        fixed: 0,
        done: 0,
        botsHidden: 0,
      },
      options,
      revision: rev,
    };
  }

  function load(filter: TodayFilter): TodayVM {
    const r = store.query({
      view: "today",
      who: filter.who,
      primary: filter.primary,
      priority: filter.priority,
    } as TodaySpec);

    if ((r as { view: string }).view !== "today") {
      const o = store.query({ view: "options" });
      revision = o.revision;
      return emptyVM(o.options, o.revision);
    }

    const today = r as TodayResult;
    revision = today.revision;

    const fixed: TodayFixedVM[] = today.fixed.map(toFixedVM);
    const fixedDone: TodayFixedVM[] = [];
    const done: TodayVM["done"][number][] = [];

    for (const day of today.done) {
      const rows: DoneRow[] = [];
      for (const row of day.rows) {
        if ("rowId" in row) {
          const vm = toFixedVM(row);
          fixedDone.push({ ...vm, mark: "done" });
        } else {
          rows.push({ ...row, kind: row.temp ? "临时追加" : "未完事项" });
        }
      }
      if (rows.length > 0) {
        done.push({ day: day.day, rows });
      }
    }

    return {
      day: today.day,
      cards: today.cards,
      undated: today.undated,
      fixed,
      fixedDone,
      done,
      counts: today.counts,
      options: today.options,
      revision: today.revision,
    };
  }

  function subscribe(listener: () => void): () => void {
    return store.subscribe(() => listener());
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

  async function reschedule(
    recordId: string,
    to: Exclude<TodayBucket, "overdue">,
    move?: MoveTarget,
  ): Promise<TodayWrite> {
    const op: OpInput = move
      ? { kind: "item.reschedule", ref: { recordId }, to, move }
      : { kind: "item.reschedule", ref: { recordId }, to };
    const res = await run(op);
    if (!res.ok || !res.previous) {
      return toWrite(res);
    }
    const p = res.previous;
    const undo = (): Promise<TodayWrite> => {
      if (move) {
        return run({
          kind: "item.move",
          ref: { recordId },
          to: { caseId: p.caseId, primary: p.primary, secondary: p.secondary },
          due: p.due,
        }).then((r) => toWrite(r));
      }
      if (p.due !== null) {
        return run({ kind: "item.postpone", ref: { recordId }, due: p.due }).then((r) => toWrite(r));
      }
      return run({ kind: "item.update", ref: { recordId }, patch: { due: null } }).then((r) => toWrite(r));
    };
    return toWrite(res, undo);
  }

  async function regroup(recordId: string, to: MoveTarget): Promise<TodayWrite> {
    const res = await run({ kind: "item.move", ref: { recordId }, to });
    if (!res.ok || !res.previous) {
      return toWrite(res);
    }
    const p = res.previous;
    const undo = (): Promise<TodayWrite> =>
      run({
        kind: "item.move",
        ref: { recordId },
        to: { caseId: p.caseId, primary: p.primary, secondary: p.secondary },
        due: p.due,
      }).then((r) => toWrite(r));
    return toWrite(res, undo);
  }

  async function completeItem(recordId: string): Promise<TodayWrite> {
    const res = await run({ kind: "item.complete", ref: { recordId } });
    return toWrite(res, () => run({ kind: "item.uncomplete", ref: { recordId } }).then((r) => toWrite(r)));
  }

  async function uncompleteItem(recordId: string): Promise<TodayWrite> {
    const res = await run({ kind: "item.uncomplete", ref: { recordId } });
    return toWrite(res, () => run({ kind: "item.complete", ref: { recordId } }).then((r) => toWrite(r)));
  }

  return {
    load,
    subscribe,
    checkToday,
    skipToday,
    reschedule,
    regroup,
    uncheckToday,
    completeItem,
    uncompleteItem,
  };
}
