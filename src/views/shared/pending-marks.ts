import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { PendingWrite, Store } from "../../modules/store/contract";

/** 0.0.8：行上「待写入」小标（手机写成排单、写入设备尚未处理）。 */
export const MOBILE_PENDING_TAG = "待写入";

export interface PendingState {
  /** 本机插件队列里尚未刷入的修改（可「撤销这次修改」）。 */
  plugin: readonly PendingWrite[];
  /** 手机排单里尚未有回执的（只看不撤）。 */
  mobile: readonly PendingWrite[];
  /** 手机待写入涉及的行（recordId 或新建标题），含刚排入、尚未重读的。 */
  mobileTargets: ReadonlySet<string>;
}

export const EMPTY_PENDING: PendingState = { plugin: [], mobile: [], mobileTargets: new Set() };

export async function loadPending(store: Store): Promise<PendingState> {
  const [plugin, mobile] = await Promise.all([
    store.pendingWrites({ source: "plugin" }),
    store.pendingWrites({ source: "mobile" }),
  ]);
  const targets = new Set<string>();
  for (const w of mobile.items) if (w.target) targets.add(w.target);
  return { plugin: plugin.items, mobile: mobile.items, mobileTargets: targets };
}

export interface PendingHandle {
  state: PendingState;
  reload(): void;
  /** ApplyResult.queued 时先把该行标上，等下一次重读再以数据层为准。 */
  markQueued(target: string): void;
}

/** 挂载时读一次，之后每个 store 事件重读；只用最后一次请求的结果；读失败保留上次。 */
export function usePendingState(store: Store): PendingHandle {
  const [state, setState] = useState<PendingState>(EMPTY_PENDING);
  const seq = useRef(0);
  const alive = useRef(true);

  const reload = useCallback(() => {
    seq.current += 1;
    const mine = seq.current;
    loadPending(store).then(
      (next) => {
        if (alive.current && mine === seq.current) setState(next);
      },
      () => undefined,
    );
  }, [store]);

  const markQueued = useCallback((target: string) => {
    setState((prev) => {
      if (prev.mobileTargets.has(target)) return prev;
      const targets = new Set(prev.mobileTargets);
      targets.add(target);
      return { ...prev, mobileTargets: targets };
    });
  }, []);

  useEffect(() => {
    alive.current = true;
    reload();
    const unsub = store.subscribe(() => reload());
    return () => {
      alive.current = false;
      unsub();
    };
  }, [store, reload]);

  return { state, reload, markQueued };
}

export const PendingContext = createContext<PendingState>(EMPTY_PENDING);

export function PendingProvider(p: { value: PendingState; children: ReactNode }): ReactElement {
  return createElement(PendingContext.Provider, { value: p.value }, p.children);
}

/** 该行是否有手机待写入。 */
export function useMobilePending(recordId: string): boolean {
  return useContext(PendingContext).mobileTargets.has(recordId);
}
