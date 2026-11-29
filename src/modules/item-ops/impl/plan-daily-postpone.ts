import { parseDaily } from "../../schema/contract";
import type { Op } from "../../store/contract";
import { clone, diffColumns, fail, findIndex } from "./plan-shared";
import type { Draft, PlanOutcome, Rec } from "./plan-shared";

/** a-004-07：日历拖日常改计划完成日。 */
export function planDailyPostpone(draft: Draft, op: Extract<Op, { kind: "daily.postpone" }>): PlanOutcome {
  // 0.0.5：due:null 清日期（写 JSON null）；"" 仍 due_required。
  const due = op.due === null ? null : op.due.trim();
  if (due === "") fail("due_required", "due");

  const doc = draft.daily();
  const index = findIndex(doc, op.ref.recordId);
  if (index < 0) fail("not_found", "recordId");
  const rec = doc.records[index] as Rec;

  /** 审合时改（A）：磁盘列是「当前状态」，字符串或单元素数组都要认。 */
  const rawStatus = rec["当前状态"];
  const status = typeof rawStatus === "string" ? rawStatus
    : Array.isArray(rawStatus) && typeof rawStatus[0] === "string" ? rawStatus[0]
    : null;
  if (status === "已完成" || status === "取消") fail("not_found", "recordId");

  const previousDue = typeof rec["计划完成日"] === "string" ? rec["计划完成日"] : null;
  const parsed = parseDaily(rec);
  const daily = parsed.ok ? parsed.value : null;
  const before = clone(rec);
  if ((previousDue ?? null) === due) fail("unchanged");
  rec["计划完成日"] = due;
  const after = clone(rec);

  draft.touch("daily");
  const columns = diffColumns(before, after);
  return {
    ok: true,
    batch: draft.batch({
      type: "update",
      recordId: op.ref.recordId,
      before: columns.before,
      after: columns.after,
      extra: { action: "postpone" },
    }),
    extras: {
      previous: {
        primary: daily?.primary ?? "",
        secondary: daily?.secondary ?? "",
        caseId: daily?.caseId ?? null,
        due: previousDue,
      },
    },
  };
}
