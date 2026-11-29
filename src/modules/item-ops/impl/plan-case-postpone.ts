import type { Op } from "../../store/contract";
import { clone, diffColumns, fail, liveCase } from "./plan-shared";
import type { Draft, PlanOutcome } from "./plan-shared";

/** a-004-08：item.postpone 用在大事项上，只改「计划完成时间」，状态不动。 */
export function planCasePostpone(draft: Draft, op: Extract<Op, { kind: "item.postpone" }>): PlanOutcome {
  // 0.0.5：due:null 清日期（写 JSON null）；"" 仍 due_required。
  const due = op.due === null ? null : op.due.trim();
  if (due === "") fail("due_required", "due");

  const doc = draft.pending();
  const { index, rec, kase } = liveCase(doc, op.ref.recordId);
  const prevDue = kase.due ?? null;
  if (prevDue === due) fail("unchanged");

  const before = clone(rec);
  const next = clone(rec);
  next["计划完成时间"] = due;
  doc.records[index] = next;
  draft.touch("pending");

  const columns = diffColumns(before, next);
  return {
    ok: true,
    batch: draft.batch({
      type: "update",
      recordId: op.ref.recordId,
      before: columns.before,
      after: columns.after,
      extra: { action: "postpone" },
    }),
    extras: { previous: { primary: kase.primary, secondary: kase.secondary, caseId: kase.caseId, due: prevDue } },
  };
}
