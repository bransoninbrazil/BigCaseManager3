import type { ApplyResult, Op, Store } from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type { TodayWrite } from "../today/today-port";
import type { RoutineActDraft, RoutineGroupDraft, RoutinePort, RoutineVM } from "./routine-port";

type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

export function createStoreRoutinePort(
  store: Store,
  errorText: (e: { code: ErrorTextCode }) => string,
): RoutinePort {
  let revision = 0;

  const run = (op: OpInput): Promise<ApplyResult> =>
    store.apply({ ...op, expectRevision: revision } as Op);

  const toWrite = (res: ApplyResult, undo?: () => Promise<TodayWrite>): TodayWrite => {
    if (res.ok) {
      return undo ? { ok: true, undo } : { ok: true };
    }
    return { ok: false, message: errorText(res.error) };
  };

  const restoreUndo = (res: ApplyResult): (() => Promise<TodayWrite>) | undefined => {
    if (res.ok && res.trashId !== undefined) {
      const trashId = res.trashId;
      return () => run({ kind: "trash.restore", trashId }).then((r) => toWrite(r));
    }
    return undefined;
  };

  const load = (primary: string): RoutineVM => {
    try {
      const r = store.query({ view: "routine", primary });
      if (r.view === "routine") {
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
        counts: { visible: 0, groups: 0, acts: 0 },
        options: o.options,
        revision: o.revision,
        ready: false,
      };
    }
    throw new Error("options query failed");
  };

  const subscribe = (l: () => void): (() => void) => store.subscribe(() => l());

  const createGroup = (group: RoutineGroupDraft, acts: readonly RoutineActDraft[]): Promise<TodayWrite> =>
    run({ kind: "routine.create", input: { ...group, acts } }).then((res) => toWrite(res));

  const updateGroup = (
    id: string,
    patch: { name?: string; primary?: string; secondary?: string; note?: string | null },
  ): Promise<TodayWrite> =>
    run({ kind: "routine.update", ref: { recordId: id }, patch }).then((res) => {
      const prev = res.ok ? res.previous?.routine : undefined;
      const undo = prev
        ? () =>
            run({
              kind: "routine.update",
              ref: { recordId: prev.recordId },
              patch: {
                name: prev.name,
                primary: prev.primary,
                secondary: prev.secondary,
                note: prev.note,
              },
            }).then((r) => toWrite(r))
        : undefined;
      return toWrite(res, undo);
    });

  const deleteGroup = (id: string): Promise<TodayWrite> =>
    run({ kind: "routine.delete", ref: { recordId: id } }).then((res) =>
      toWrite(res, restoreUndo(res)),
    );

  const reorderGroup = (
    id: string,
    before: string | null,
    undoBefore?: string | null,
  ): Promise<TodayWrite> =>
    run({ kind: "routine.reorder", recordId: id, beforeRecordId: before }).then((res) => {
      const undo =
        undoBefore !== undefined
          ? () =>
              run({
                kind: "routine.reorder",
                recordId: id,
                beforeRecordId: undoBefore,
              }).then((r) => toWrite(r))
          : undefined;
      return toWrite(res, undo);
    });

  const createAct = (
    id: string,
    act: RoutineActDraft,
    beforeActId?: string | null,
  ): Promise<TodayWrite> =>
    run({
      kind: "routine.actCreate",
      ref: { recordId: id },
      input: act,
      beforeActId,
    }).then((res) => toWrite(res));

  const updateAct = (
    id: string,
    actId: string,
    patch: Partial<RoutineActDraft>,
  ): Promise<TodayWrite> =>
    run({
      kind: "routine.actUpdate",
      ref: { recordId: id, actId },
      patch,
    }).then((res) => {
      const prev = res.ok ? res.previous?.act : undefined;
      const undo = prev
        ? () =>
            run({
              kind: "routine.actUpdate",
              ref: { recordId: prev.recordId, actId: prev.actId },
              patch: prev.input,
            }).then((r) => toWrite(r))
        : undefined;
      return toWrite(res, undo);
    });

  const deleteAct = (id: string, actId: string): Promise<TodayWrite> =>
    run({ kind: "routine.actDelete", ref: { recordId: id, actId } }).then((res) =>
      toWrite(res, restoreUndo(res)),
    );

  const reorderAct = (
    id: string,
    actId: string,
    before: string | null,
    undoBefore?: string | null,
  ): Promise<TodayWrite> =>
    run({
      kind: "routine.actReorder",
      ref: { recordId: id, actId },
      beforeActId: before,
    }).then((res) => {
      const undo =
        undoBefore !== undefined
          ? () =>
              run({
                kind: "routine.actReorder",
                ref: { recordId: id, actId },
                beforeActId: undoBefore,
              }).then((r) => toWrite(r))
          : undefined;
      return toWrite(res, undo);
    });

  return {
    load,
    subscribe,
    createGroup,
    updateGroup,
    deleteGroup,
    reorderGroup,
    createAct,
    updateAct,
    deleteAct,
    reorderAct,
  };
}
