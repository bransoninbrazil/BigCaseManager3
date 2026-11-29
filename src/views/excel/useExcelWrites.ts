import { useCallback, useRef, useState } from "react";
import type { FlowNotice } from "../flow/useFlowToast";
import type { ExcelCol, ExcelPatch, ExcelPort, ExcelWrite } from "./excel-port";

export const LEFT_VIEW_TEXT = "已移出当前视图";
export const DELETED_TEXT = "已移入回收站（只删这一条，大事项保留）";
export const ROW_WILL_LEAVE_TEXT = "负责人只剩机器人，该行将离开表格";

export const cellKey = (recordId: string, col: ExcelCol): string => `${recordId}:${col}`;

export interface ExcelWrites {
  busyIds: ReadonlySet<string>;
  failed: ReadonlyMap<string, string>;
  cellErrors: ReadonlyMap<string, string>;
  write(recordId: string, col: ExcelCol, patch: ExcelPatch): Promise<boolean>;
  remove(recordId: string): Promise<boolean>;
  retry(recordId: string): void;
  clearFailed(): void;
  clearCellError(recordId: string, col: ExcelCol): void;
}

export function useExcelWrites(opts: {
  port: ExcelPort;
  showNotice(n: FlowNotice): void;
  refresh(): void;
  isVisible(recordId: string): boolean;
  followText: string;
}): ExcelWrites {
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [cellErrors, setCellErrors] = useState<ReadonlyMap<string, string>>(() => new Map());

  const pendingRef = useRef<Map<string, () => Promise<boolean>>>(new Map());
  const writeRef = useRef<(recordId: string, col: ExcelCol, patch: ExcelPatch) => Promise<boolean>>(
    () => Promise.resolve(false),
  );
  const removeRef = useRef<(recordId: string) => Promise<boolean>>(() => Promise.resolve(false));

  const undoOf = useCallback(
    (w: ExcelWrite): (() => void) | undefined => {
      if (!w.ok || !w.undo) return undefined;
      const undo = w.undo;
      return () => {
        void undo().then((u) => {
          if (!u.ok) opts.showNotice({ kind: "error", text: u.message });
          opts.refresh();
        });
      };
    },
    [opts],
  );

  const addBusy = useCallback((id: string) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const removeBusy = useCallback((id: string) => {
    setBusyIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const setFailedMsg = useCallback((id: string, message: string) => {
    setFailed((prev) => {
      const next = new Map(prev);
      next.set(id, message);
      return next;
    });
  }, []);

  const clearFailedId = useCallback((id: string) => {
    setFailed((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const setCellError = useCallback((key: string, message: string) => {
    setCellErrors((prev) => {
      const next = new Map(prev);
      next.set(key, message);
      return next;
    });
  }, []);

  const clearCellErrorKey = useCallback((key: string) => {
    setCellErrors((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const write = useCallback(
    async (recordId: string, col: ExcelCol, patch: ExcelPatch): Promise<boolean> => {
      pendingRef.current.set(recordId, () => writeRef.current(recordId, col, patch));
      addBusy(recordId);
      const w = await opts.port.update(recordId, patch);
      removeBusy(recordId);

      if (!w.ok) {
        if (w.field !== null) {
          setCellError(cellKey(recordId, col), w.message);
          pendingRef.current.delete(recordId);
          opts.refresh();
          return false;
        }
        setFailedMsg(recordId, w.message);
        return false;
      }

      clearFailedId(recordId);
      clearCellErrorKey(cellKey(recordId, col));
      pendingRef.current.delete(recordId);
      opts.refresh();

      const texts: string[] = [];
      if (w.notices.includes("follow_case")) texts.push(opts.followText);
      if (w.notices.includes("row_will_leave")) texts.push(ROW_WILL_LEAVE_TEXT);

      if (!opts.isVisible(recordId)) {
        opts.showNotice({
          kind: "done",
          text: [LEFT_VIEW_TEXT, ...texts].join(" · "),
          undo: undoOf(w),
        });
      } else if (texts.length > 0) {
        opts.showNotice({ kind: "done", text: texts.join(" · ") });
      }
      return true;
    },
    [
      opts,
      addBusy,
      removeBusy,
      setFailedMsg,
      clearFailedId,
      setCellError,
      clearCellErrorKey,
      undoOf,
    ],
  );

  const remove = useCallback(
    async (recordId: string): Promise<boolean> => {
      pendingRef.current.set(recordId, () => removeRef.current(recordId));
      addBusy(recordId);
      const w = await opts.port.remove(recordId);
      removeBusy(recordId);

      if (!w.ok) {
        setFailedMsg(recordId, w.message);
        pendingRef.current.set(recordId, () => removeRef.current(recordId));
        return false;
      }

      clearFailedId(recordId);
      pendingRef.current.delete(recordId);
      opts.showNotice({ kind: "deleted", text: DELETED_TEXT, undo: undoOf(w) });
      opts.refresh();
      return true;
    },
    [opts, addBusy, removeBusy, setFailedMsg, clearFailedId, undoOf],
  );

  writeRef.current = write;
  removeRef.current = remove;

  const retry = useCallback((recordId: string) => {
    const fn = pendingRef.current.get(recordId);
    if (fn) void fn();
  }, []);

  const clearFailed = useCallback(() => {
    setFailed(new Map());
  }, []);

  const clearCellError = useCallback(
    (recordId: string, col: ExcelCol) => {
      clearCellErrorKey(cellKey(recordId, col));
    },
    [clearCellErrorKey],
  );

  return {
    busyIds,
    failed,
    cellErrors,
    write,
    remove,
    retry,
    clearFailed,
    clearCellError,
  };
}
