import { useState, type ReactElement } from "react";
import type { PendingWrite, Store } from "../modules/store/contract";
import type { PendingState } from "../views/shared/pending-marks";
import { ConfirmDialog } from "../ui/confirm/ConfirmDialog";

export const PLUGIN_COUNT_TEXT = (n: number): string => `本机 ${n} 条修改待写入`;
export const MOBILE_COUNT_TEXT = (n: number): string => `手机 ${n} 条待写入`;
export const FAILED_TEXT = "上次没写成，下一轮再试";
export const DISCARD_CONFIRM = {
  title: "放弃这次修改？",
  body: "这条修改还没写入，放弃后不会再写；已经写入的不受影响（已写入的到「最近修改」里撤销）。",
  ok: "放弃这次修改",
} as const;

export interface PendingBarProps {
  state: PendingState;
  store: Store;
  errorText(e: { code: string }): string;
  /** 撤销后让壳层重读待写入。 */
  onChanged(): void;
}

/** 0.0.8 待写入条：本机插件队列（可「放弃这次修改」，二次确认；0.1.0 改名，「撤销这次修改」留给已写入的 undoWrite）+ 手机待写入计数（只看）。都为 0 时不显示。 */
export function PendingBar(p: PendingBarProps): ReactElement | null {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<PendingWrite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plugin = p.state.plugin.length;
  const mobile = p.state.mobile.length;
  if (plugin === 0 && mobile === 0) return null;

  const discard = async (w: PendingWrite): Promise<void> => {
    setConfirm(null);
    setBusy(true);
    setError(null);
    const res = await p.store.discardPluginQueue(w.id);
    setBusy(false);
    if (!res.ok) setError(p.errorText(res.error));
    p.onChanged();
  };

  const items = [...p.state.plugin, ...p.state.mobile];

  return (
    <div className="bcm2-pending" role="status" data-plugin={plugin} data-mobile={mobile}>
      {plugin > 0 ? (
        <span className="bcm2-pending-count" data-source="plugin">
          {PLUGIN_COUNT_TEXT(plugin)}
        </span>
      ) : null}
      {mobile > 0 ? (
        <span className="bcm2-pending-count" data-source="mobile">
          {MOBILE_COUNT_TEXT(mobile)}
        </span>
      ) : null}
      <button
        type="button"
        className="bcm2-btn"
        data-role="pending-toggle"
        aria-expanded={open ? "true" : "false"}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "收起" : "查看"}
      </button>
      {open ? (
        <ul className="bcm2-pending-list">
          {items.map((w) => (
            <li key={w.id} className="bcm2-pending-item" data-source={w.source} data-failed={w.failed ? "true" : undefined}>
              <span className="bcm2-pending-summary">{w.summary}</span>
              {w.failed ? <span className="bcm2-pending-failed">{FAILED_TEXT}</span> : null}
              {w.source === "plugin" ? (
                <button type="button" className="bcm2-btn" data-role="discard" disabled={busy} onClick={() => setConfirm(w)}>
                  放弃这次修改
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <span className="bcm2-pending-error" data-kind="error" role="alert">
          {error}
        </span>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        title={DISCARD_CONFIRM.title}
        body={DISCARD_CONFIRM.body}
        confirmLabel={DISCARD_CONFIRM.ok}
        danger={true}
        onConfirm={() => {
          if (confirm) void discard(confirm);
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
