import { useCallback, useRef, useState } from "react";
import type { TodayWrite } from "../today/today-port";
import type { FlowNotice } from "../flow/useFlowToast";

export interface WriteNotice {
  kind: "done" | "deleted";
  text: string;
}

export interface PageWrites {
  busyIds: ReadonlySet<string>;
  failed: ReadonlyMap<string, string>;
  run(id: string, fn: () => Promise<TodayWrite>, notice?: WriteNotice): Promise<boolean>;
  retry(id: string): void;
}

export function usePageWrites(opts: {
  showNotice(n: FlowNotice): void;
  refresh(): void;
}): PageWrites {
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState<Map<string, string>>(() => new Map());
  const pending = useRef(
    new Map<string, { fn: () => Promise<TodayWrite>; notice?: WriteNotice }>(),
  );

  const run = useCallback(
    async (id: string, fn: () => Promise<TodayWrite>, notice?: WriteNotice): Promise<boolean> => {
      pending.current.set(id, { fn, notice });
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });

      const res = await fn();

      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });

      if (res.ok) {
        setFailed((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
        pending.current.delete(id);
        if (notice) {
          opts.showNotice({
            kind: notice.kind,
            text: notice.text,
            undo: res.undo
              ? () => {
                  void res.undo?.().then((u) => {
                    if (!u.ok) opts.showNotice({ kind: "error", text: u.message });
                    opts.refresh();
                  });
                }
              : undefined,
          });
        }
        opts.refresh();
        return true;
      }

      setFailed((prev) => {
        const next = new Map(prev);
        next.set(id, res.message);
        return next;
      });
      opts.refresh();
      return false;
    },
    [opts.showNotice, opts.refresh],
  );

  const retry = useCallback(
    (id: string): void => {
      const p = pending.current.get(id);
      if (p) void run(id, p.fn, p.notice);
    },
    [run],
  );

  return { busyIds, failed, run, retry };
}
