import { useCallback, useMemo } from "react";
import type { FlowResult, ItemRow, Op, Store } from "../../modules/store/contract";
import type { FlowNotice } from "./useFlowToast";
import type { ErrorTextCode } from "../shared/services";

// Op 是联合类型，Omit 要逐成员分配（审合补）
type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

export interface RowActions {
  toggleUrgent(row: ItemRow): void;
  postpone(row: ItemRow, dueIso: string): void;
  archive(row: ItemRow): void;
  completeWhole(row: ItemRow): void;
  cancelWhole(row: ItemRow): void;
}

export interface RowActionsDeps {
  store: Store;
  errorText(e: { code: ErrorTextCode }): string;
  resultRef: { current: FlowResult };
  refresh(): void;
  showNotice(n: FlowNotice): void;
}

export function useRowActions(deps: RowActionsDeps): RowActions {
  const { store, errorText, resultRef, refresh, showNotice } = deps;

  const run = useCallback(
    async (op: OpInput, rev?: number) => {
      const res = await store.apply({
        ...op,
        expectRevision: rev ?? resultRef.current.revision,
      } as Op);
      if (res.ok) {
        refresh();
      } else {
        showNotice({ kind: "error", text: errorText(res.error) });
        refresh();
      }
      return res;
    },
    [store, errorText, resultRef, refresh, showNotice],
  );

  const toggleUrgent = useCallback(
    (row: ItemRow) => {
      void run({
        kind: "item.update",
        ref: { recordId: row.recordId },
        patch: { urgent: !row.urgent },
      });
    },
    [run],
  );

  const postpone = useCallback(
    (row: ItemRow, dueIso: string) => {
      void run({
        kind: "item.postpone",
        ref: { recordId: row.recordId },
        due: dueIso,
      });
    },
    [run],
  );

  const archive = useCallback(
    (row: ItemRow) => {
      const ref = { recordId: row.recordId };
      void run({ kind: "item.archive", ref }).then((res) => {
        if (!res.ok) return;
        showNotice({
          kind: "done",
          text: "已归档",
          undo: () => {
            void run({ kind: "item.unarchive", ref });
          },
        });
      });
    },
    [run, showNotice],
  );

  const completeWhole = useCallback(
    (row: ItemRow) => {
      const ref = { recordId: row.recordId };
      void run({ kind: "item.setWhole", ref, status: "完成" }).then((res) => {
        if (!res.ok) return;
        const ids = res.affected ?? [];
        showNotice({
          kind: "done",
          text: `已整体完成 ${ids.length} 条`,
          undo: () => {
            void (async () => {
              // 连续撤销：下一条用上一条返回的 revision，避免 refresh 未落地时版本冲突（审合补）
              let rev: number | undefined;
              for (const id of ids) {
                const r = await run({ kind: "item.uncomplete", ref: { recordId: id } }, rev);
                if (!r.ok) break;
                rev = r.revision;
              }
            })();
          },
        });
      });
    },
    [run, showNotice],
  );

  const cancelWhole = useCallback(
    (row: ItemRow) => {
      void run({
        kind: "item.setWhole",
        ref: { recordId: row.recordId },
        status: "取消",
      });
    },
    [run],
  );

  return useMemo(
    () => ({ toggleUrgent, postpone, archive, completeWhole, cancelWhole }),
    [toggleUrgent, postpone, archive, completeWhole, cancelWhole],
  );
}
