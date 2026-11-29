import type { ApplyResult, Op, Store } from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type { TodayWrite } from "../today/today-port";
import type { DailyDraft, DailyPort, DailyStatusFilter, DailyVM } from "./daily-port";

type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

export function createStoreDailyPort(
  store: Store,
  errorText: (e: { code: ErrorTextCode }) => string,
): DailyPort {
  let revision = 0;

  const run = (op: OpInput): Promise<ApplyResult> =>
    store.apply({ ...op, expectRevision: revision } as Op);

  const toWrite = (res: ApplyResult, undo?: () => Promise<TodayWrite>): TodayWrite => {
    if (res.ok) {
      return undo ? { ok: true, undo } : { ok: true };
    }
    return { ok: false, message: errorText(res.error) };
  };

  const load = (primary: string | null, status: DailyStatusFilter): DailyVM => {
    try {
      const r = store.query({ view: "daily", primary, status });
      if (r.view === "daily") {
        revision = r.revision;
        return {
          groups: r.groups,
          counts: r.counts,
          options: r.options,
          revision: r.revision,
          ready: true,
        };
      }
    } catch {
      // fall through to options fallback
    }
    const o = store.query({ view: "options" });
    if (o.view === "options") {
      revision = o.revision;
      return {
        groups: [],
        counts: { visible: 0, groups: 0, open: 0, done: 0 },
        options: o.options,
        revision: o.revision,
        ready: false,
      };
    }
    throw new Error("options query failed");
  };

  const subscribe = (l: () => void): (() => void) => store.subscribe(() => l());

  const create = (draft: DailyDraft): Promise<TodayWrite> =>
    run({ kind: "daily.create", input: draft }).then((res) => toWrite(res));

  const update = (id: string, patch: Partial<DailyDraft>): Promise<TodayWrite> =>
    run({ kind: "daily.update", ref: { recordId: id }, patch }).then((res) => {
      if (res.ok && res.previous?.daily) {
        const { recordId: _r, ...prev } = res.previous.daily;
        const undo = (): Promise<TodayWrite> =>
          run({ kind: "daily.update", ref: { recordId: id }, patch: prev }).then((r) =>
            toWrite(r),
          );
        return toWrite(res, undo);
      }
      return toWrite(res);
    });

  const remove = (id: string): Promise<TodayWrite> =>
    run({ kind: "daily.delete", ref: { recordId: id } }).then((res) => {
      if (res.ok && res.trashId) {
        const trashId = res.trashId;
        const undo = (): Promise<TodayWrite> =>
          run({ kind: "trash.restore", trashId }).then((r) => toWrite(r));
        return toWrite(res, undo);
      }
      return toWrite(res);
    });

  const reorder = (
    id: string,
    before: string | null,
    undoBefore?: string | null,
  ): Promise<TodayWrite> =>
    run({ kind: "daily.reorder", recordId: id, beforeRecordId: before }).then((res) => {
      if (res.ok && undoBefore !== undefined) {
        const undo = (): Promise<TodayWrite> =>
          run({ kind: "daily.reorder", recordId: id, beforeRecordId: undoBefore }).then((r) =>
            toWrite(r),
          );
        return toWrite(res, undo);
      }
      return toWrite(res);
    });

  const move = (
    id: string,
    to: { caseId: string; itemNumber?: string | null; beforeRecordId?: string | null },
    undoBefore?: string | null,
  ): Promise<TodayWrite> =>
    run({ kind: "daily.move", ref: { recordId: id }, to }).then((res) => {
      const prev = res.ok ? res.previous?.daily : undefined;
      if (res.ok && prev && typeof prev.caseId === "string" && prev.caseId.length > 0) {
        const caseId = prev.caseId;
        const itemNumber = prev.itemNumber ?? null;
        const undo = (): Promise<TodayWrite> =>
          run({
            kind: "daily.move",
            ref: { recordId: id },
            to: { caseId, itemNumber, beforeRecordId: undoBefore ?? null },
          }).then((r) => toWrite(r));
        return toWrite(res, undo);
      }
      return toWrite(res);
    });

  const reorderGroup = (
    caseId: string,
    before: string | null,
    undoBefore?: string | null,
  ): Promise<TodayWrite> =>
    run({ kind: "daily.groupReorder", caseId, beforeCaseId: before }).then((res) => {
      if (res.ok && undoBefore !== undefined) {
        const undo = (): Promise<TodayWrite> =>
          run({ kind: "daily.groupReorder", caseId, beforeCaseId: undoBefore }).then((r) =>
            toWrite(r),
          );
        return toWrite(res, undo);
      }
      return toWrite(res);
    });

  const removeGroup = (caseId: string | null): Promise<TodayWrite> =>
    run({ kind: "daily.groupDelete", caseId }).then((res) => {
      if (res.ok && res.trashId) {
        const trashId = res.trashId;
        const undo = (): Promise<TodayWrite> =>
          run({ kind: "trash.restore", trashId }).then((r) => toWrite(r));
        return toWrite(res, undo);
      }
      return toWrite(res);
    });

  return {
    load,
    subscribe,
    create,
    update,
    remove,
    reorder,
    move,
    reorderGroup,
    removeGroup,
  };
}
