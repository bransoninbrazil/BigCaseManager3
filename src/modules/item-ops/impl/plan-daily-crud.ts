import type { Daily, DailyStatus } from "../../schema/contract";
import { parseDaily } from "../../schema/contract";
import type { DailyInput, Op } from "../../store/contract";
import type { Case } from "../../schema/contract";
import type { DailyOrderDoc, Draft, PlanOutcome, Rec, TableDoc } from "./plan-shared";
import { asCase, checkLabels, checkNewName, clone, diffColumns, fail, findIndex, trashEntry } from "./plan-shared";

function textOf(rec: Rec, key: string): string {
  const v = rec[key];
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return "";
}

function listOf(rec: Rec, key: string): string[] {
  const v = rec[key];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  if (typeof v === "string" && v !== "") return [v];
  return [];
}

function liveDaily(doc: TableDoc, recordId: string): { index: number; rec: Rec } {
  const index = findIndex(doc, recordId);
  if (index < 0) fail("not_found", "recordId");
  return { index, rec: doc.records[index]! };
}

function findCase(draft: Draft, caseId: string): Case {
  const pending = draft.pending();
  const rec = pending.records[findIndex(pending, caseId)];
  const kase = asCase(rec);
  if (kase === null || kase.archived) fail("case_required", "caseId");
  return kase;
}

function parsedDaily(rec: Rec, pending: Rec[]): Daily | null {
  const parsed = parseDaily(rec, pending);
  return parsed.ok ? parsed.value : null;
}

function snapshot(rec: Rec, pending: Rec[]): DailyInput & { recordId: string } {
  const d = parsedDaily(rec, pending);
  return {
    recordId: rec.record_id,
    caseId: d?.caseId ?? "",
    itemNumber: d?.itemNumber ?? null,
    name: d?.name ?? textOf(rec, "小事项"),
    owners: d?.owners ?? listOf(rec, "负责人"),
    helpers: d?.helpers ?? listOf(rec, "协助人"),
    status: d?.status ?? null,
    due: d?.due ?? null,
    feedbackAt: d?.feedbackAt ?? null,
    percent: d?.percent ?? null,
    progress: d?.progress ?? null,
    primary: d?.primary ?? textOf(rec, "一级标签"),
    secondary: d?.secondary ?? textOf(rec, "二级标签"),
  };
}

function prevOf(input: DailyInput & { recordId: string }): {
  primary: string; secondary: string; caseId: string | null; due: string | null;
  daily: DailyInput & { recordId: string };
} {
  return { primary: input.primary, secondary: input.secondary, caseId: input.caseId === "" ? null : input.caseId, due: input.due ?? null, daily: input };
}

function place(ids: readonly string[], id: string, before: string | null | undefined): string[] {
  const rest = ids.filter((x) => x !== id);
  if (before === undefined || before === null || !rest.includes(before)) return [...rest, id];
  const at = rest.indexOf(before);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

function groupKey(caseId: string | null): string {
  return caseId ?? "";
}

function itemsOf(order: DailyOrderDoc, key: string): string[] {
  return order.items[key] ?? [];
}

function setItems(order: DailyOrderDoc, key: string, ids: readonly string[]): void {
  order.items[key] = [...ids];
}

function removeFromOrder(order: DailyOrderDoc, recordId: string): void {
  for (const key of Object.keys(order.items)) {
    order.items[key] = (order.items[key] ?? []).filter((id) => id !== recordId);
  }
}

function ensureGroup(order: DailyOrderDoc, caseId: string): void {
  if (caseId !== "" && !order.groups.includes(caseId)) order.groups = [...order.groups, caseId];
}

function writeField(rec: Rec, key: string, value: unknown, asArray: boolean): void {
  rec[key] = asArray && !Array.isArray(value) && value !== null && value !== undefined ? [value] : value;
}

function applyInput(rec: Rec, input: Partial<DailyInput>, caseTitle: string | undefined): void {
  if (input.name !== undefined) rec["小事项"] = input.name;
  if (input.owners !== undefined) rec["负责人"] = [...input.owners];
  if (input.helpers !== undefined) rec["协助人"] = [...input.helpers];
  if (input.primary !== undefined) rec["一级标签"] = [input.primary];
  if (input.secondary !== undefined) rec["二级标签"] = [input.secondary];
  if (input.due !== undefined) rec["计划完成日"] = input.due;
  if (input.feedbackAt !== undefined) rec["反馈日期"] = input.feedbackAt;
  if (input.progress !== undefined) rec["进度说明"] = input.progress;
  if (input.percent !== undefined) rec["完成%"] = input.percent;
  if (input.itemNumber !== undefined) rec["未完编号"] = input.itemNumber ?? "";
  if (input.status !== undefined) {
    const current = rec["当前状态"];
    const asArray = Array.isArray(current);
    writeField(rec, "当前状态", input.status, asArray);
  }
  if (caseTitle !== undefined) rec["大事项"] = caseTitle;
}

function moveInOrder(order: DailyOrderDoc, recordId: string, fromKey: string, toKey: string, before: string | null | undefined): void {
  removeFromOrder(order, recordId);
  if (fromKey !== "" && fromKey !== toKey) {
    // leave empty group keys in items as empty arrays; groups list unchanged except ensure target
  }
  if (toKey !== "") ensureGroup(order, toKey);
  setItems(order, toKey, place(itemsOf(order, toKey), recordId, before));
}

export function planDailyCreate(draft: Draft, op: Extract<Op, { kind: "daily.create" }>): PlanOutcome {
  const input = op.input;
  if (input.caseId === "") fail("case_required", "caseId");
  const kase = findCase(draft, input.caseId);
  const name = checkNewName(input.name);
  checkLabels(draft, input.primary, input.secondary);
  const recordId = draft.ctx.ids.createId();
  const rec = {
    record_id: recordId,
    小事项: name,
    未完编号: input.itemNumber ?? "",
    大事项: kase.name,
    负责人: [...input.owners],
    协助人: [...input.helpers],
    当前状态: input.status ?? null,
    一级标签: [input.primary],
    二级标签: [input.secondary],
    进度说明: input.progress ?? "",
    "完成%": input.percent ?? 0,
    反馈日期: input.feedbackAt ?? null,
    计划完成日: input.due ?? null,
  } as Rec;
  const doc = draft.daily();
  doc.records.push(rec);
  draft.touch("daily");
  const order = draft.dailyOrder();
  ensureGroup(order, input.caseId);
  setItems(order, input.caseId, place(itemsOf(order, input.caseId), recordId, null));
  draft.touch("dailyOrder");
  const { record_id: _id, ...after } = rec;
  return { ok: true, batch: draft.batch({ type: "create", recordId, before: {}, after }), extras: { created: { caseId: input.caseId } } };
}

export function planDailyUpdate(draft: Draft, op: Extract<Op, { kind: "daily.update" }>): PlanOutcome {
  const doc = draft.daily();
  const { index, rec } = liveDaily(doc, op.ref.recordId);
  const pending = draft.pending().records;
  const beforeSnap = snapshot(rec, pending);
  const patch = op.patch;
  if (patch.name !== undefined) checkNewName(patch.name);
  const nextPrimary = patch.primary ?? beforeSnap.primary;
  const nextSecondary = patch.secondary ?? beforeSnap.secondary;
  if (patch.primary !== undefined || patch.secondary !== undefined) checkLabels(draft, nextPrimary, nextSecondary);
  const next = clone(rec);
  let caseTitle: string | undefined;
  const moving = patch.caseId !== undefined && patch.caseId !== beforeSnap.caseId;
  if (moving) {
    if (patch.caseId === undefined || patch.caseId === "") fail("case_required", "caseId");
    caseTitle = findCase(draft, patch.caseId).name;
  }
  applyInput(next, { ...patch, primary: nextPrimary, secondary: nextSecondary }, caseTitle);
  const d = diffColumns(rec, next);
  if (Object.keys(d.after).length === 0 && !moving) fail("unchanged");
  doc.records[index] = next;
  draft.touch("daily");
  if (moving && patch.caseId !== undefined) {
    const order = draft.dailyOrder();
    moveInOrder(order, rec.record_id, groupKey(beforeSnap.caseId === "" ? null : beforeSnap.caseId), patch.caseId, null);
    draft.touch("dailyOrder");
  }
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after }), extras: { previous: prevOf(beforeSnap) } };
}

export function planDailyDelete(draft: Draft, op: Extract<Op, { kind: "daily.delete" }>): PlanOutcome {
  const doc = draft.daily();
  const { index, rec } = liveDaily(doc, op.ref.recordId);
  const pending = draft.pending().records;
  const beforeSnap = snapshot(rec, pending);
  doc.records.splice(index, 1);
  draft.touch("daily");
  const order = draft.dailyOrder();
  removeFromOrder(order, rec.record_id);
  draft.touch("dailyOrder");
  const entry = trashEntry(draft, { kind: "daily", type: "日常", itemIds: [rec.record_id], records: { [rec.record_id]: clone(rec) }, caseId: beforeSnap.caseId || null });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  const trashId = entry["trashId"] as string;
  return { ok: true, batch: draft.batch({ type: "delete", recordId: rec.record_id, before: clone(rec), after: {}, extra: { trash_id: trashId } }), extras: { trashId } };
}

export function planDailyReorder(draft: Draft, op: Extract<Op, { kind: "daily.reorder" }>): PlanOutcome {
  const doc = draft.daily();
  const rec = liveDaily(doc, op.recordId).rec;
  const pending = draft.pending().records;
  const key = groupKey(parsedDaily(rec, pending)?.caseId ?? null);
  const order = draft.dailyOrder();
  const current = itemsOf(order, key);
  const fallback = doc.records.filter((r) => groupKey(parsedDaily(r, pending)?.caseId ?? null) === key).map((r) => r.record_id);
  const preferred = [...current.filter((id) => fallback.includes(id)), ...fallback.filter((id) => !current.includes(id))];
  setItems(order, key, place(preferred, op.recordId, op.beforeRecordId));
  draft.touch("dailyOrder");
  const previous = { primary: "", secondary: "", caseId: key === "" ? null : key, due: null, order: { items: { [key]: preferred } } };
  return { ok: true, batch: draft.batch({ type: "catalog", before: { items: { [key]: preferred } }, after: { items: { [key]: order.items[key] } }, extra: { action: "daily.reorder" } }), extras: { previous } };
}

export function planDailyMove(draft: Draft, op: Extract<Op, { kind: "daily.move" }>): PlanOutcome {
  const doc = draft.daily();
  const { index, rec } = liveDaily(doc, op.ref.recordId);
  const pending = draft.pending().records;
  const beforeSnap = snapshot(rec, pending);
  if (op.to.caseId === "") fail("case_required", "caseId");
  const kase = findCase(draft, op.to.caseId);
  const next = clone(rec);
  applyInput(next, { itemNumber: op.to.itemNumber }, kase.name);
  const d = diffColumns(rec, next);
  doc.records[index] = next;
  draft.touch("daily");
  const order = draft.dailyOrder();
  moveInOrder(order, rec.record_id, groupKey(beforeSnap.caseId === "" ? null : beforeSnap.caseId), op.to.caseId, op.to.beforeRecordId);
  draft.touch("dailyOrder");
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after, extra: { action: "move" } }), extras: { previous: prevOf(beforeSnap) } };
}

export function planDailyGroupReorder(draft: Draft, op: Extract<Op, { kind: "daily.groupReorder" }>): PlanOutcome {
  if (op.caseId === "") fail("validation_failed", "caseId");
  const order = draft.dailyOrder();
  const previousGroups = [...order.groups];
  if (!order.groups.includes(op.caseId)) {
    const pending = draft.pending().records;
    const exists = draft.daily().records.some((r) => parsedDaily(r, pending)?.caseId === op.caseId);
    if (!exists) fail("not_found", "caseId");
    order.groups = [...order.groups, op.caseId];
  }
  order.groups = place(order.groups, op.caseId, op.beforeCaseId);
  draft.touch("dailyOrder");
  const previous = { primary: "", secondary: "", caseId: op.caseId, due: null, order: { groups: previousGroups } };
  return { ok: true, batch: draft.batch({ type: "catalog", before: { groups: previousGroups }, after: { groups: order.groups }, extra: { action: "daily.groupReorder" } }), extras: { previous } };
}
