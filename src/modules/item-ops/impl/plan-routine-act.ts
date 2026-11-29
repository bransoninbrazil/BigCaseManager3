import type { RoutineAct } from "../../schema/contract";
import { parseRoutine, serializeRoutineActs } from "../../schema/contract";
import type { ZonePref } from "../../recurrence/contract";
import type { Op, RoutineActInput } from "../../store/contract";
import type { Draft, PlanOutcome, Rec, TableDoc } from "./plan-shared";
import { clone, diffColumns, fail, findIndex, trashEntry } from "./plan-shared";

const PREF_BY_ZONE: Record<string, ZonePref> = {
  "America/Sao_Paulo": "巴西",
  "America/Mexico_City": "墨西哥",
  "Asia/Shanghai": "中国",
  "Asia/Ho_Chi_Minh": "越南",
  "巴西": "巴西",
  "墨西哥": "墨西哥",
  "中国": "中国",
  "越南": "越南",
  system: "跟随系统",
  跟随系统: "跟随系统",
};

function liveRoutine(doc: TableDoc, recordId: string): { index: number; rec: Rec } {
  const index = findIndex(doc, recordId);
  if (index < 0) fail("not_found", "recordId");
  return { index, rec: doc.records[index]! };
}

function actsOf(rec: Rec): RoutineAct[] {
  const parsed = parseRoutine(rec);
  if (!parsed.ok) fail("parse_failed", "例行规则");
  return [...parsed.value.acts];
}

function writeActs(rec: Rec, acts: readonly RoutineAct[]): void {
  rec["例行规则"] = serializeRoutineActs(acts, rec.record_id);
}

function nextActId(groupId: string, acts: readonly { id: string }[]): string {
  const prefix = `${groupId}#`;
  let max = -1;
  for (const act of acts) {
    if (!act.id.startsWith(prefix)) continue;
    const n = Number(act.id.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${max + 1}`;
}

function zonePrefOf(tz: string): ZonePref {
  return PREF_BY_ZONE[tz] ?? "巴西";
}

function asInput(act: RoutineAct): RoutineActInput {
  return {
    rule: act.rule,
    time: act.time,
    startDay: act.startDay,
    action: act.action,
    owners: act.owners,
    helpers: act.helpers,
    ownerIds: act.ownerIds,
    helperIds: act.helperIds,
    tz: zonePrefOf(act.tz),
  };
}

function fromInput(id: string, input: RoutineActInput): RoutineAct {
  if (input.startDay.trim() === "") fail("validation_failed", "startDay");
  return {
    id,
    text: "",
    kind: "",
    time: input.time,
    startDay: input.startDay,
    action: input.action,
    owners: input.owners,
    helpers: input.helpers,
    ownerIds: input.ownerIds ?? [],
    helperIds: input.helperIds ?? [],
    tz: input.tz,
    rule: input.rule,
  };
}

function placeActs(acts: RoutineAct[], act: RoutineAct, beforeActId: string | null | undefined): RoutineAct[] {
  const rest = acts.filter((a) => a.id !== act.id);
  if (beforeActId === undefined || beforeActId === null) return [...rest, act];
  const at = rest.findIndex((a) => a.id === beforeActId);
  if (at < 0) return [...rest, act];
  return [...rest.slice(0, at), act, ...rest.slice(at)];
}

function basePrev(rec: Rec): { primary: string; secondary: string; caseId: null; due: null } {
  const text = (key: string): string => {
    const v = rec[key];
    if (typeof v === "string") return v;
    if (Array.isArray(v) && typeof v[0] === "string") return v[0];
    return "";
  };
  return { primary: text("一级标签"), secondary: text("二级标签"), caseId: null, due: null };
}

export function planRoutineActCreate(draft: Draft, op: Extract<Op, { kind: "routine.actCreate" }>): PlanOutcome {
  const doc = draft.routine();
  const { index, rec } = liveRoutine(doc, op.ref.recordId);
  const current = actsOf(rec);
  const act = fromInput(nextActId(rec.record_id, current), op.input);
  const nextRec = clone(rec);
  writeActs(nextRec, placeActs(current, act, op.beforeActId));
  const d = diffColumns(rec, nextRec);
  doc.records[index] = nextRec;
  draft.touch("routine");
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after, extra: { action: "actCreate", actId: act.id } }), extras: { created: { caseId: rec.record_id } } };
}

export function planRoutineActUpdate(draft: Draft, op: Extract<Op, { kind: "routine.actUpdate" }>): PlanOutcome {
  const doc = draft.routine();
  const { index, rec } = liveRoutine(doc, op.ref.recordId);
  const current = actsOf(rec);
  const at = current.findIndex((a) => a.id === op.ref.actId);
  if (at < 0) fail("not_found", "actId");
  const old = current[at]!;
  const merged: RoutineActInput = { ...asInput(old), ...op.patch };
  const nextAct = fromInput(old.id, merged);
  const nextRec = clone(rec);
  const nextActs = current.slice();
  nextActs[at] = nextAct;
  writeActs(nextRec, nextActs);
  const d = diffColumns(rec, nextRec);
  if (Object.keys(d.after).length === 0) fail("unchanged");
  doc.records[index] = nextRec;
  draft.touch("routine");
  const previous = { ...basePrev(rec), act: { recordId: rec.record_id, actId: old.id, input: asInput(old) } };
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after, extra: { action: "actUpdate", actId: old.id } }), extras: { previous } };
}

export function planRoutineActDelete(draft: Draft, op: Extract<Op, { kind: "routine.actDelete" }>): PlanOutcome {
  const doc = draft.routine();
  const { index, rec } = liveRoutine(doc, op.ref.recordId);
  const current = actsOf(rec);
  const at = current.findIndex((a) => a.id === op.ref.actId);
  if (at < 0) fail("not_found", "actId");
  const nextRec = clone(rec);
  writeActs(nextRec, current.filter((a) => a.id !== op.ref.actId));
  const d = diffColumns(rec, nextRec);
  doc.records[index] = nextRec;
  draft.touch("routine");
  const entry = trashEntry(draft, { kind: "routine-act", type: "例行", itemIds: [rec.record_id], records: { [rec.record_id]: clone(rec) }, actId: op.ref.actId });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  const trashId = entry["trashId"] as string;
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after, extra: { action: "actDelete", actId: op.ref.actId, trash_id: trashId } }), extras: { trashId } };
}

export function planRoutineActReorder(draft: Draft, op: Extract<Op, { kind: "routine.actReorder" }>): PlanOutcome {
  const doc = draft.routine();
  const { index, rec } = liveRoutine(doc, op.ref.recordId);
  const current = actsOf(rec);
  const target = current.find((a) => a.id === op.ref.actId);
  if (target === undefined) fail("not_found", "actId");
  const beforeIds = current.map((a) => a.id);
  const nextRec = clone(rec);
  writeActs(nextRec, placeActs(current, target, op.beforeActId));
  const d = diffColumns(rec, nextRec);
  if (Object.keys(d.after).length === 0) fail("unchanged");
  doc.records[index] = nextRec;
  draft.touch("routine");
  const previous = { ...basePrev(rec), order: { actIds: beforeIds } };
  return { ok: true, batch: draft.batch({ type: "update", recordId: rec.record_id, before: d.before, after: d.after, extra: { action: "actReorder", actId: op.ref.actId } }), extras: { previous } };
}
