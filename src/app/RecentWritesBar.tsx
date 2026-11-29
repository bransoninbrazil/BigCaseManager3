import { useEffect, useState, type ReactElement } from "react";
import type { RecentWrite, Store } from "../modules/store/contract";
import { isWritableSourceKind } from "../modules/store/contract";
import type { TimezonePort } from "../modules/timezone/contract";
import { ConfirmDialog } from "../ui/confirm/ConfirmDialog";
import { RECENT_COUNT_TEXT, UNDO_CONFIRM, UNDO_LABEL, UNDO_ONLY_LATEST } from "./source-kinds";

export interface RecentWritesBarProps {
  store: Store;
  clock: TimezonePort;
  errorText(e: { code: string }): string;
  onChanged(): void;
}

export function RecentWritesBar(p: RecentWritesBarProps): ReactElement | null {
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<RecentWrite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = p.store.subscribe(() => setTick((t) => t + 1));
    return () => {
      unsubscribe();
    };
  }, [p.store]);

  void tick;

  const s = p.store.source();
  // 审合：数据层实际按时间先后排（最后一条最新，undoWrite 只认最后一条；data-api-010 §6 没写顺序）。界面倒过来，最新在上。
  const list = [...p.store.recentWrites()].reverse();

  if (!isWritableSourceKind(s.kind) || list.length === 0) {
    return null;
  }

  const onConfirm = async (): Promise<void> => {
    if (confirm === null) {
      return;
    }
    const id = confirm.id;
    setConfirm(null);
    setBusy(true);
    setError(null);
    const res = await p.store.undoWrite(id);
    setBusy(false);
    if (!res.ok) {
      setError(p.errorText(res.error));
    }
    setTick((t) => t + 1);
    p.onChanged();
  };

  return (
    <div className="bcm2-recent" role="status" data-count={list.length} data-source={s.kind}>
      <span className="bcm2-recent-count">{RECENT_COUNT_TEXT(list.length)}</span>
      <button
        type="button"
        className="bcm2-btn"
        data-role="recent-toggle"
        aria-expanded={open ? "true" : "false"}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "收起" : "查看"}
      </button>
      {open ? (
        <ul className="bcm2-recent-list">
          {list.map((w, i) => (
            <li
              key={w.id}
              className="bcm2-recent-item"
              data-id={w.id}
              data-latest={i === 0 ? "true" : "false"}
            >
              <time className="bcm2-recent-time">
                {p.clock.formatLocal(w.time, p.clock.deviceTimeZone(), "time")}
              </time>
              <span className="bcm2-recent-summary">{w.summary}</span>
              <button
                type="button"
                className="bcm2-btn"
                data-role="undo"
                disabled={i !== 0 || busy || !s.writable}
                title={i !== 0 ? UNDO_ONLY_LATEST : undefined}
                onClick={() => setConfirm(w)}
              >
                {UNDO_LABEL}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error !== null ? (
        <span className="bcm2-recent-error" data-kind="error" role="alert">
          {error}
        </span>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        title={UNDO_CONFIRM.title}
        body={UNDO_CONFIRM.body}
        confirmLabel={UNDO_CONFIRM.ok}
        danger={true}
        onConfirm={() => {
          void onConfirm();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
