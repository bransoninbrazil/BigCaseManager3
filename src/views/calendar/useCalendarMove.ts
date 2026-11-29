import { useCallback, useMemo, useRef, useState } from "react";
import type { FlowNotice } from "../flow/useFlowToast";
import type { CalendarMoveRef, CalendarPort } from "./calendar-port";

export interface CalendarMoveDeps {
  port: Pick<CalendarPort, "moveToDay">;
  showNotice(n: FlowNotice): void;
  refresh(): void;
}

export interface CalendarMove {
  savingIds: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
  /** 该条失败时的原因（行上小字）；没有返回 null。 */
  errorOf(recordId: string): string | null;
  move(ref: CalendarMoveRef, day: string): void;
  /** 用上次失败的 ref 与 day 再试一次；没有记录则什么都不做。 */
  retry(recordId: string): void;
}

export function useCalendarMove(deps: CalendarMoveDeps): CalendarMove {
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const attempts = useRef(new Map<string, { ref: CalendarMoveRef; day: string }>());

  const move = useCallback(
    (ref: CalendarMoveRef, day: string): void => {
      const id = ref.recordId;
      attempts.current.set(id, { ref, day });
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      setFailedIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setErrors((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });

      void deps.port.moveToDay(ref, day).then((res) => {
        setSavingIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        if (res.ok) {
          attempts.current.delete(id);
          deps.refresh();
          const undoFn = res.undo;
          const undo =
            undoFn === undefined
              ? undefined
              : (): void => {
                  void undoFn().then((u) => {
                    if (!u.ok) {
                      deps.showNotice({ kind: "error", text: u.message });
                    }
                    deps.refresh();
                  });
                };
          deps.showNotice({ kind: "done", text: `已改到 ${day}`, undo });
        } else {
          setFailedIds((prev) => {
            const next = new Set(prev);
            next.add(id);
            return next;
          });
          setErrors((prev) => {
            const next = new Map(prev);
            next.set(id, res.message);
            return next;
          });
          deps.showNotice({ kind: "error", text: res.message });
          deps.refresh();
        }
      });
    },
    [deps.port, deps.showNotice, deps.refresh],
  );

  const retry = useCallback(
    (recordId: string): void => {
      const a = attempts.current.get(recordId);
      if (a === undefined) return;
      move(a.ref, a.day);
    },
    [move],
  );

  const errorOf = useCallback(
    (recordId: string): string | null => errors.get(recordId) ?? null,
    [errors],
  );

  return useMemo(
    () => ({ savingIds, failedIds, errorOf, move, retry }),
    [savingIds, failedIds, errorOf, move, retry],
  );
}
