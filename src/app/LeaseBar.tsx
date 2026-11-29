import { useState, type ReactElement } from "react";
import type { Store } from "../modules/store/contract";
import { isWritableSourceKind } from "../modules/store/contract";

export interface LeaseBarProps {
  store: Store;
  errorText(e: { code: string }): string;
  /** 接手成功后让壳层刷新来源/只读状态。 */
  onChanged(): void;
}

/** 0.0.8 只读条：沙盒或（0.1.0）正式数据（可写）且本机不是写入设备时显示；「设为写入设备」接 store.claimWriter()（可能返回 old_plugin_active / not_writer / lease_conflict，用 errorText 显示）。 */
export function LeaseBar(p: LeaseBarProps): ReactElement | null {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  // 0.1.0：正式数据（可写）也走 0.0.8 的写入设备租约
  if (!isWritableSourceKind(p.store.source().kind)) return null;
  const lease = p.store.leaseState();
  if (lease.writer) return null;
  const text = lease.deviceId !== null
    ? "另一台设备正在写入，本机只读"
    : "本机还不是写入设备，只读";

  const claim = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const res = await p.store.claimWriter();
    setBusy(false);
    if (!res.ok) setError(p.errorText(res.error));
    setTick((t) => t + 1);
    p.onChanged();
  };

  return (
    <div className="bcm2-lease" role="status" data-state={lease.deviceId !== null ? "other-device" : "none"}>
      <span className="bcm2-lease-text">{text}</span>
      <button type="button" className="bcm2-btn" data-role="claim-writer" disabled={busy} onClick={() => void claim()}>
        设为写入设备
      </button>
      {error ? <span className="bcm2-lease-error" role="alert">{error}</span> : null}
    </div>
  );
}
