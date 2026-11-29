import { parseDaily } from "../../schema/contract";
import type { Op } from "../../store/contract";
import type { Draft, PlanOutcome, Rec } from "./plan-shared";
import { fail, trashEntry } from "./plan-shared";

function resolvedCaseId(rec: Rec, pending: Rec[]): string | null {
  const parsed = parseDaily(rec, pending);
  if (!parsed.ok) return null;
  return parsed.value.caseId;
}

function matches(rec: Rec, pending: Rec[], caseId: string | null): boolean {
  return resolvedCaseId(rec, pending) === caseId;
}

/** 整组删除只删该组日常、不删大事项；caseId null 删未挂组。 */
export function planDailyGroupDelete(draft: Draft, op: Extract<Op, { kind: "daily.groupDelete" }>): PlanOutcome {
  const pending = draft.pending().records;
  const doc = draft.daily();
  const targets = doc.records.filter((rec) => matches(rec, pending, op.caseId));
  if (targets.length === 0) fail("not_found", "caseId");
  const records: Record<string, Rec> = {};
  const itemIds: string[] = [];
  for (const rec of targets) {
    records[rec.record_id] = { ...rec };
    itemIds.push(rec.record_id);
  }
  const remove = new Set(itemIds);
  doc.records = doc.records.filter((rec) => !remove.has(rec.record_id));
  draft.touch("daily");
  const order = draft.dailyOrder();
  const key = op.caseId ?? "";
  if (key !== "") order.groups = order.groups.filter((id) => id !== key);
  delete order.items[key];
  for (const k of Object.keys(order.items)) {
    order.items[k] = (order.items[k] ?? []).filter((id) => !remove.has(id));
  }
  draft.touch("dailyOrder");
  const entry = trashEntry(draft, {
    kind: "daily-group",
    type: "日常（整组）",
    caseId: op.caseId,
    itemIds,
    records,
  });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  const trashId = entry["trashId"] as string;
  return {
    ok: true,
    batch: draft.batch({ type: "delete", before: { itemIds }, after: {}, extra: { trash_id: trashId, action: "groupDelete" } }),
    extras: { trashId },
  };
}
