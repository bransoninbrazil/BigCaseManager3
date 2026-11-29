import type { Scheduler } from "../contract";
import { SCHEDULER_MS } from "../constants";

export function createScheduler(onTick: () => void, intervalMs = SCHEDULER_MS): Scheduler {
  let id: ReturnType<typeof setInterval> | null = null;
  return {
    start() {
      if (id !== null) return;
      id = setInterval(onTick, intervalMs);
    },
    stop() {
      if (id !== null) clearInterval(id);
      id = null;
    },
  };
}
