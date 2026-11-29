import { serializeRoutineActs } from "../../schema/contract";
import type { Op, RoutineActInput } from "../../store/contract";
import type { Draft, PlanOutcome, Rec, TableDoc } from "./plan-shared";
import { checkLabels, checkNewName, clone, diffColumns, fail, findIndex, trashEntry } from "./plan-shared";

function textOf(rec: Rec, key: string): string {
  const v = rec[key];
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return "";
}

function place(ids: readonly string[], id: string, before: string | null): string[] {
  const rest = ids.filter((x) => x !== id);
  if (before === null || !rest.includes(before)) return [...rest, id];
  const at = rest.indexOf(before);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

function recordIds(doc: TableDoc): string[] {
  return doc.records.map((r) => r.record_id);
}

function liveRoutine(doc: TableDoc, recordId: string): { index: number; rec: Rec } {
  const index = findIndex(doc, recordId);
  if (index < 0) fail("not_found", "recordId");
  return { index, rec: doc.records[index]! };
}

function prevBase(rec: Rec): { primary: string; secondary: string; caseId: null; due: null } {
  return { primary: textOf(rec, "一级标签"), secondary: textOf(rec, "二级标签"), caseId: null, due: null };
}

function optionalActs(input: { acts?: readonly RoutineActInput[] } | undefined, groupId: string): unknown[] {
  if (input?.acts === undefined || input.acts.length === 0) return [];
  const acts = input.acts.map((a, i) => ({
    id: `${groupId}#${i}`,
    text: "",
    kind: "",
    time: a.time,
    startDay: a.startDay,
    action: a.action,
    owners: a.owners,
    helpers: a.helpers,
    ownerIds: a.ownerIds ?? [],
    helperIds: a.helperIds ?? [],
    tz: a.tz,
    rule: a.rule,
  }));
  return serializeRoutineActs(acts, groupId);
}

export function planRoutineCreate(draft: Draft, op: Extract<Op, { kind: "routine.create" }>): PlanOutcome {
  const name = checkNewName(op.input.name);
  checkLabels(draft, op.input.primary, op.input.secondary);
  const recordId = draft.ctx.ids.createId();
  const rec = {
    record_id: recordId,
    事项: name,
    事项说明: op.input.note ?? "",
    一级标签: [op.input.primary],
    二级标签: [op.input.secondary],
    负责人: [],
    协助人: [],
    状态: [],
    例行规则: optionalActs(op.input, recordId),
  } as Rec;
  const doc = draft.routine();
  doc.records.push(rec);
  draft.touch("routine");
  const order = draft.routineOrder();
  order.ids = place(order.ids, recordId, null);
  draft.touch("routineOrder");
  const { record_id: _id, ...after } = rec;
  return { ok: true, batch: draft.batch({ type: "create", recordId, before: {}, after }), extras: { created: { caseId: recordId } } };
}

export function planRoutineUpdate(draft: Draft, op: Extract<Op, { kind: "routine.update" }>): PlanOutcome {
  const doc = draft.routine();
  const { index, rec } = liveRoutine(doc, op.ref.recordId);
  const patch = op.patch;
  const name = patch.name !== undefined ? checkNewName(patch.name) : textOf(rec, "事项");
  const primary = patch.primary ?? textOf(rec, "一级标签");
  const secondary = patch.secondary ?? textOf(rec, "二级标签");
  if (patch.primary !== undefined || patch.secondary !== undefined) checkLabels(draft, primary, secondary);
  const note = patch.note !== undefined ? patch.note : (typeof rec["事项说明"] === "string" ? rec["事项说明"] : null);
  const previous = {
    ...prevBase(rec),
    routine: { recordId: rec.record_id, name: textOf(rec, "事项"), primary: textOf(rec, "一级标签"), secondary: textOf(rec, "二级标签"), note: typeof rec["事项说明"] === "string" ? rec["事项说明"] : null },
  };
  const next = clone(rec);
  next["事项"] = name;
  next["一级标签"] = [primary];
  next["二级标签"] = [secondary];
  if (patch.note !== undefined) next["事项说明"] = note ?? "";
  const d = diffColumns(rec, next);
  if (Object.keys(d.after).length === 0) fail("unchanged");
  doc.records[index] = next;
  draft.touch("routine");
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after }), extras: { previous } };
}

export function planRoutineDelete(draft: Draft, op: Extract<Op, { kind: "routine.delete" }>): PlanOutcome {
  const doc = draft.routine();
  const { index, rec } = liveRoutine(doc, op.ref.recordId);
  const records = { [rec.record_id]: clone(rec) };
  doc.records.splice(index, 1);
  draft.touch("routine");
  const order = draft.routineOrder();
  order.ids = order.ids.filter((id) => id !== rec.record_id);
  draft.touch("routineOrder");
  const entry = trashEntry(draft, { kind: "routine", type: "例行", originalIndex: index, itemIds: [rec.record_id], records });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  const trashId = entry["trashId"] as string;
  return { ok: true, batch: draft.batch({ type: "delete", recordId: rec.record_id, before: clone(rec), after: {}, extra: { trash_id: trashId } }), extras: { trashId } };
}

export function planRoutineReorder(draft: Draft, op: Extract<Op, { kind: "routine.reorder" }>): PlanOutcome {
  const doc = draft.routine();
  if (findIndex(doc, op.recordId) < 0) fail("not_found", "recordId");
  const order = draft.routineOrder();
  const current = [...order.ids];
  const fallback = recordIds(doc);
  const preferred = [...current.filter((id) => fallback.includes(id)), ...fallback.filter((id) => !current.includes(id))];
  const previous = { primary: "", secondary: "", caseId: null, due: null, order: { ids: preferred } };
  order.ids = place(preferred, op.recordId, op.beforeRecordId);
  draft.touch("routineOrder");
  return { ok: true, batch: draft.batch({ type: "catalog", before: { ids: preferred }, after: { ids: order.ids }, extra: { action: "routine.reorder" } }), extras: { previous } };
}

