/** 手机上写成排单的 op（主包可引用，不拉按需块）。 */
import type { Op } from "../contract";

const KINDS = new Set<Op["kind"]>([
  "item.create",
  "item.update",
  "item.complete",
  "item.completeStage",
  "item.setWhole",
  "item.reschedule",
  "item.postpone",
  "day.check",
]);

export function isMobileEnqueueOp(op: Op): boolean {
  return KINDS.has(op.kind);
}
