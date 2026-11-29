import { useCallback, useMemo } from "react";
import {
  optimisticMove,
  optimisticReorder,
  type ApplyResult,
  type CaseRow,
  type FlowResult,
  type MoveTarget,
  type Op,
  type Store,
} from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type { FlowNotice } from "./useFlowToast";

// Op 是联合类型，Omit 要逐成员分配
type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

export interface DragActions {
  /** 立刻返回乐观结果；内部 apply，失败则 onRollback(base) */
  reorderCase(base: FlowResult, caseId: string, beforeCaseId: string | null): FlowResult;
  moveItem(base: FlowResult, recordId: string, to: MoveTarget, cases: readonly CaseRow[]): FlowResult;
}

export interface DragActionsDeps {
  store: Store;
  errorText(e: { code: ErrorTextCode }): string;
  resultRef: { current: FlowResult };
  refresh(): void;
  showNotice(n: FlowNotice): void;
  onOptimistic(next: FlowResult): void;
  onRollback(base: FlowResult): void;
}

function seedOf(base: FlowResult): string[] {
  return base.groups.map((g) => g.case?.caseId).filter((id): id is string => !!id);
}

export function useDragActions(deps: DragActionsDeps): DragActions {
  const { store, errorText, resultRef, refresh, showNotice, onOptimistic, onRollback } = deps;

  const run = useCallback(
    async (op: OpInput): Promise<ApplyResult> => {
      return store.apply({
        ...op,
        expectRevision: resultRef.current.revision,
      } as Op);
    },
    [store, resultRef],
  );

  const fail = useCallback(
    (base: FlowResult, res: Extract<ApplyResult, { ok: false }>): void => {
      showNotice({ kind: "error", text: errorText(res.error) });
      onRollback(base);
      refresh();
    },
    [showNotice, errorText, onRollback, refresh],
  );

  const reorderCase = useCallback(
    (base: FlowResult, caseId: string, beforeCaseId: string | null): FlowResult => {
      const next = optimisticReorder(base, caseId, beforeCaseId);
      onOptimistic(next);
      void run({ kind: "case.reorder", caseId, beforeCaseId, seed: seedOf(base) }).then((res) => {
        if (res.ok) refresh();
        else fail(base, res);
      });
      return next;
    },
    [onOptimistic, run, refresh, fail],
  );

  const moveItem = useCallback(
    (base: FlowResult, recordId: string, to: MoveTarget, cases: readonly CaseRow[]): FlowResult => {
      const next = optimisticMove(base, { recordId, to }, cases);
      onOptimistic(next);
      void run({ kind: "item.move", ref: { recordId }, to }).then((res) => {
        if (!res.ok) {
          fail(base, res);
          return;
        }
        refresh();
        const previous = res.previous;
        showNotice({
          kind: "done",
          text: "已移动",
          undo: previous
            ? () => {
                void run({
                  kind: "item.move",
                  ref: { recordId },
                  to: {
                    caseId: previous.caseId,
                    primary: previous.primary,
                    secondary: previous.secondary,
                  },
                  due: previous.due,
                }).then((undoRes) => {
                  if (undoRes.ok) refresh();
                  else {
                    showNotice({ kind: "error", text: errorText(undoRes.error) });
                    refresh();
                  }
                });
              }
            : undefined,
        });
      });
      return next;
    },
    [onOptimistic, run, refresh, fail, showNotice, errorText],
  );

  return useMemo(() => ({ reorderCase, moveItem }), [reorderCase, moveItem]);
}
