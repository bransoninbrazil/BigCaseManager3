import { useCallback, useEffect, useRef, useState } from "react";
import type { ApplyResult, FlowResult, Op, OpenStatus, Store, StoreError } from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type { FlowNotice } from "./useFlowToast";
import { TOAST_LEAVE_MS } from "./useFlowToast";
import { rowLabelOf } from "./forms/row-label";

export interface RestoreState {
  recordId: string;
  choices: readonly OpenStatus[];
}

export interface FlowSubmitDeps {
  store: Store;
  errorText(e: { code: ErrorTextCode }): string;
  resultRef: { current: FlowResult };
  refresh(): void;
  showNotice(n: FlowNotice): void;
  beginLeave(): void;
}

export interface FlowSubmit {
  savingIds: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
  leavingIds: ReadonlySet<string>;
  rowErrors: ReadonlyMap<string, string>;
  restore: RestoreState | null;
  pendingNextDue: { recordId: string; label: string } | null;
  onNextDue(dueIso: string): void;
  onNextDueCancel(): void;
  onToggle(recordId: string, label: string, status: string): void;
  onRetry(recordId: string, label: string): void;
  onRestorePick(status: string): void;
  onRestoreCancel(): void;
}

function toggleSet(prev: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(prev);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

export function useFlowSubmit(deps: FlowSubmitDeps): FlowSubmit {
  const { store, errorText, resultRef, refresh, showNotice, beginLeave } = deps;
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set());
  const [leavingIds, setLeavingIds] = useState<ReadonlySet<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const [restore, setRestore] = useState<RestoreState | null>(null);
  const [pendingNextDue, setPendingNextDue] = useState<{ recordId: string; label: string } | null>(null);
  const failedOps = useRef(new Map<string, { op: Op; label: string }>());
  const leaveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const clearLeaveTimer = useCallback((id: string) => {
    const t = leaveTimers.current.get(id);
    if (t !== undefined) {
      clearTimeout(t);
      leaveTimers.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const timers = leaveTimers.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const markSaving = useCallback((id: string, on: boolean) => {
    setSavingIds((prev) => toggleSet(prev, id, on));
  }, []);
  const markFailed = useCallback((id: string, on: boolean) => {
    setFailedIds((prev) => toggleSet(prev, id, on));
  }, []);
  const markLeaving = useCallback((id: string, on: boolean) => {
    setLeavingIds((prev) => toggleSet(prev, id, on));
  }, []);
  const setRowError = useCallback((id: string, msg: string | null) => {
    setRowErrors((prev) => {
      const next = new Map(prev);
      if (msg === null) next.delete(id);
      else next.set(id, msg);
      return next;
    });
  }, []);

  const runApply = useCallback(
    async (op: Op, recordId: string, label: string): Promise<ApplyResult> => {
      markSaving(recordId, true);
      markFailed(recordId, false);
      setRowError(recordId, null);
      const res = await store.apply(op);
      markSaving(recordId, false);
      if (!res.ok) {
        const err: StoreError = res.error;
        if (err.code === "need_restore_status") {
          setRestore({ recordId, choices: err.choices });
          return res;
        }
        if (err.code === "due_required") {
          setPendingNextDue({ recordId, label });
          return res;
        }
        failedOps.current.set(recordId, { op, label });
        markFailed(recordId, true);
        setRowError(recordId, errorText(err));
        return res;
      }
      failedOps.current.delete(recordId);
      const notices = res.notices ?? [];
      const warnings = res.warnings ?? [];
      let follow = false;
      for (const n of notices) if (n.code === "follow_case") follow = true;
      let journalFailed = false;
      for (const w of warnings) if (w.code === "journal_failed") journalFailed = true;
      const undo = (): void => {
        beginLeave();
        clearLeaveTimer(recordId);
        markLeaving(recordId, false);
        if (op.kind === "item.completeStage") {
          const createdId = res.created?.recordId;
          void (async () => {
            const un = await runApply(
              { kind: "item.uncomplete", ref: { recordId }, expectRevision: resultRef.current.revision },
              recordId,
              label,
            );
            if (createdId !== undefined && un.ok) {
              await runApply(
                { kind: "item.delete", ref: { recordId: createdId }, expectRevision: un.revision },
                createdId,
                label,
              );
            }
          })();
        } else {
          void runApply(
            { kind: "item.uncomplete", ref: { recordId }, expectRevision: resultRef.current.revision },
            recordId,
            label,
          );
        }
      };
      let text =
        op.kind === "item.complete"
          ? `已完成「${label}」`
          : op.kind === "item.completeStage"
            ? res.stage?.ended === true
              ? "已完成本环节，整件结束"
              : "已完成本环节"
            : "已保存";
      if (journalFailed) text = `${text}。${errorText({ code: "journal_failed" })}`;
      if (follow) text = `${text} · ${errorText({ code: "follow_case" })}`;
      // 撤销已 beginLeave：成功 uncomplete 不覆盖 leaving 提示条
      if (op.kind === "item.complete" || op.kind === "item.completeStage" || journalFailed || follow) {
        showNotice({
          kind: "done",
          text,
          undo: op.kind === "item.complete" || op.kind === "item.completeStage" ? undo : undefined,
        });
      }
      if (op.kind === "item.complete" || op.kind === "item.completeStage") {
        clearLeaveTimer(recordId);
        markLeaving(recordId, true);
      }
      refresh();
      if (op.kind === "item.complete" || op.kind === "item.completeStage") {
        const still = resultRef.current.rows.some((r) => r.recordId === recordId);
        if (!still) {
          markLeaving(recordId, false);
        } else {
          leaveTimers.current.set(
            recordId,
            setTimeout(() => {
              leaveTimers.current.delete(recordId);
              markLeaving(recordId, false);
            }, TOAST_LEAVE_MS),
          );
        }
      }
      return res;
    },
    [store, errorText, markSaving, markFailed, markLeaving, setRowError, refresh, showNotice, beginLeave, resultRef, clearLeaveTimer],
  );

  const onToggle = useCallback(
    (recordId: string, label: string, status: string) => {
      const rev = resultRef.current.revision;
      if (status === "完成") {
        void runApply({ kind: "item.uncomplete", ref: { recordId }, expectRevision: rev }, recordId, label);
      } else {
        void runApply({ kind: "item.completeStage", ref: { recordId }, expectRevision: rev }, recordId, label);
      }
    },
    [runApply, resultRef],
  );

  const onNextDue = useCallback(
    (dueIso: string) => {
      if (pendingNextDue === null) return;
      const pending = pendingNextDue;
      setPendingNextDue(null);
      void runApply(
        {
          kind: "item.completeStage",
          ref: { recordId: pending.recordId },
          next: { due: dueIso },
          expectRevision: resultRef.current.revision,
        },
        pending.recordId,
        pending.label,
      );
    },
    [pendingNextDue, runApply, resultRef],
  );
  const onNextDueCancel = useCallback(() => {
    setPendingNextDue(null);
  }, []);

  const onRetry = useCallback(
    (recordId: string, label: string) => {
      const last = failedOps.current.get(recordId);
      if (!last) return;
      void runApply({ ...last.op, expectRevision: resultRef.current.revision } as Op, recordId, last.label);
    },
    [runApply, resultRef],
  );

  const onRestorePick = useCallback(
    (status: string) => {
      if (!restore) return;
      const { recordId } = restore;
      setRestore(null);
      const label = rowLabelOf(resultRef.current, recordId);
      void runApply(
        {
          kind: "item.uncomplete",
          ref: { recordId },
          expectRevision: resultRef.current.revision,
          restoreTo: status as OpenStatus,
        },
        recordId,
        label,
      );
    },
    [restore, runApply, resultRef],
  );

  const onRestoreCancel = useCallback(() => setRestore(null), []);

  return {
    savingIds,
    failedIds,
    leavingIds,
    rowErrors,
    restore,
    pendingNextDue,
    onNextDue,
    onNextDueCancel,
    onToggle,
    onRetry,
    onRestorePick,
    onRestoreCancel,
  };
}
