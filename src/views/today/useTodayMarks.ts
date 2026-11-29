import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowNotice } from "../flow/useFlowToast";
import { TODAY_LEAVE_MS } from "./today-layout";
import type { TodayFixedVM, TodayPort, TodayWrite } from "./today-port";

export interface TodayMarksDeps {
  port: Pick<TodayPort, "checkToday" | "skipToday" | "uncheckToday" | "completeItem" | "uncompleteItem">;
  showNotice(n: FlowNotice): void;
  refresh(): void;
}

export interface TodayMarks {
  leavingIds: ReadonlySet<string>;
  busyIds: ReadonlySet<string>;
  completeItem(recordId: string, label: string): void;
  uncompleteItem(recordId: string): void;
  toggleFixed(row: TodayFixedVM): void;
  skipFixed(row: TodayFixedVM): void;
}

function addId(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const n = new Set(set);
  n.add(id);
  return n;
}

function removeId(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const n = new Set(set);
  n.delete(id);
  return n;
}

export function useTodayMarks(deps: TodayMarksDeps): TodayMarks {
  const { port, showNotice, refresh } = deps;
  const [leavingIds, setLeavingIds] = useState<ReadonlySet<string>>(new Set());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  // 同步判重：setState 的 updater 可能延后执行，不能在 updater 里置标志
  const leavingRef = useRef<ReadonlySet<string>>(new Set());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    return () => {
      for (const t of timers.current) clearTimeout(t);
      timers.current = [];
    };
  }, []);

  const finish = useCallback(
    (res: TodayWrite, kind: FlowNotice["kind"], text: string): void => {
      if (res.ok) {
        refresh();
        const undoFn = res.undo;
        const undo =
          undoFn === undefined
            ? undefined
            : (): void => {
                void undoFn().then((u) => {
                  if (!u.ok) showNotice({ kind: "error", text: u.message });
                  refresh();
                });
              };
        showNotice({ kind, text, undo });
      } else {
        showNotice({ kind: "error", text: res.message });
        refresh();
      }
    },
    [showNotice, refresh],
  );

  const completeItem = useCallback(
    (recordId: string, label: string): void => {
      if (leavingRef.current.has(recordId)) return;
      leavingRef.current = addId(leavingRef.current, recordId);
      setLeavingIds(leavingRef.current);
      const t = setTimeout(() => {
        void port.completeItem(recordId).then((res) => {
          leavingRef.current = removeId(leavingRef.current, recordId);
          setLeavingIds(leavingRef.current);
          finish(res, "done", `已完成「${label}」`);
        });
      }, TODAY_LEAVE_MS);
      timers.current.push(t);
    },
    [port, finish],
  );

  const uncompleteItem = useCallback(
    (recordId: string): void => {
      setBusyIds((prev) => addId(prev, recordId));
      void port.uncompleteItem(recordId).then((res) => {
        setBusyIds((prev) => removeId(prev, recordId));
        finish(res, "done", "已撤销完成");
      });
    },
    [port, finish],
  );

  const toggleFixed = useCallback(
    (row: TodayFixedVM): void => {
      const ref = { kind: row.kind, recordId: row.recordId, actId: row.actId };
      const undoing = row.mark === "done";
      setBusyIds((prev) => addId(prev, row.rowId));
      void (undoing ? port.uncheckToday(ref) : port.checkToday(ref)).then((res) => {
        setBusyIds((prev) => removeId(prev, row.rowId));
        finish(res, "done", undoing ? `已撤销打卡「${row.title}」` : `已打卡今天「${row.title}」`);
      });
    },
    [port, finish],
  );

  const skipFixed = useCallback(
    (row: TodayFixedVM): void => {
      setBusyIds((prev) => addId(prev, row.rowId));
      void port
        .skipToday({ kind: row.kind, recordId: row.recordId, actId: row.actId })
        .then((res) => {
          setBusyIds((prev) => removeId(prev, row.rowId));
          finish(res, "deleted", `已跳过今天「${row.title}」`);
        });
    },
    [port, finish],
  );

  return useMemo(
    () => ({
      leavingIds,
      busyIds,
      completeItem,
      uncompleteItem,
      toggleFixed,
      skipFixed,
    }),
    [leavingIds, busyIds, completeItem, uncompleteItem, toggleFixed, skipFixed],
  );
}
