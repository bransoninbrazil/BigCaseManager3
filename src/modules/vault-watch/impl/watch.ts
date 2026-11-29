import type { VaultWatch } from "../contract";
import { WATCH_DEBOUNCE_MS } from "../constants";

export interface WatchTimers {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export function createVaultWatch(onFire: () => void, delayMs = WATCH_DEBOUNCE_MS, timers?: WatchTimers): VaultWatch {
  const t = timers ?? {
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  };
  let handle: unknown = null;
  return {
    trigger() {
      if (handle !== null) t.clearTimeout(handle);
      handle = t.setTimeout(() => {
        handle = null;
        onFire();
      }, delayMs);
    },
    cancel() {
      if (handle !== null) t.clearTimeout(handle);
      handle = null;
    },
  };
}
