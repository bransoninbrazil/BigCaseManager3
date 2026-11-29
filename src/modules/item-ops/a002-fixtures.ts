/** 0.0.2 A 失败测试用：直接跑纯计划函数（只供 *.test.ts 引用）。 */
import type { Op } from "../store/contract";
import { purgedPathOf, ROOTS, type Snapshot } from "../repo/contract";
import type { TimezonePort } from "../timezone/contract";
import type { PlanOutcome } from "./impl/plan-shared";
import { planOperation } from "./impl/plan";
export function planWith(clock: TimezonePort): (op: Op, snap: Snapshot) => PlanOutcome {
  return (op, snap) => {
    let n = 0;
    const now = clock.now();
    const purgedFile = purgedPathOf(ROOTS.sandbox, clock.storageDay(now).replace(/-/g, ""));
    return planOperation(op, snap, { clock, ids: { createId: () => `recNew${++n}` }, now, purgedFile });
  };
}
