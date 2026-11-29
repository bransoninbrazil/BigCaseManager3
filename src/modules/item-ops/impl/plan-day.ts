/** 审合时改（A）：以 09 残稿为起点。Draft.DayMarksDoc 与契约 DayMarksDoc 用显式转换，不用 as any。 */
import type { Op } from "../../store/contract";
import type { DayMark, DayMarkKey, DayMarksDoc as ContractDoc } from "../../day-marks/contract";
import { appendMark, findMark, removeMark } from "../../day-marks/contract";
import type { Draft, DayMarksDoc as DraftDoc, PlanOutcome } from "./plan-shared";

type DayRef = Extract<Op, { kind: "day.check" }>["ref"];

function today(draft: Draft): string {
  const { clock, now } = draft.ctx;
  return clock.formatLocal(now.toISOString(), clock.deviceTimeZone(), "date");
}

function keyOf(ref: DayRef, date: string): DayMarkKey {
  return { table: ref.table, recordId: ref.recordId, actId: ref.actId, date };
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asMark(raw: Readonly<Record<string, unknown>>): DayMark | null {
  const kind = raw["kind"];
  const table = raw["table"];
  if (kind !== "done" && kind !== "skip") return null;
  if (table !== "pending" && table !== "routine" && table !== "daily") return null;
  const recordId = asString(raw["recordId"]);
  const date = asString(raw["date"]);
  const at = asString(raw["at"]);
  if (recordId === null || date === null || at === null) return null;
  const actRaw = raw["actId"];
  const actId = actRaw === null || actRaw === undefined ? null : asString(actRaw);
  if (actRaw !== null && actRaw !== undefined && actId === null) return null;
  const timeRaw = raw["time"];
  const time = timeRaw === null || timeRaw === undefined ? null : asString(timeRaw);
  if (timeRaw !== null && timeRaw !== undefined && time === null) return null;
  const prevRaw = raw["prev"];
  const prev: Record<string, unknown> = prevRaw !== null && typeof prevRaw === "object" && !Array.isArray(prevRaw)
    ? { ...(prevRaw as Record<string, unknown>) }
    : {};
  return { kind, table, recordId, actId, time, date, at, prev };
}

function toContract(doc: DraftDoc): ContractDoc {
  const marks: DayMark[] = [];
  for (const raw of doc.marks) {
    const mark = asMark(raw);
    if (mark !== null) marks.push(mark);
  }
  return { schema: "bigcase-day-marks/v1", seq: doc.seq, marks };
}

function markRecord(mark: DayMark): Record<string, unknown> {
  return {
    kind: mark.kind,
    table: mark.table,
    recordId: mark.recordId,
    actId: mark.actId,
    time: mark.time,
    date: mark.date,
    at: mark.at,
    prev: { ...mark.prev },
  };
}

function writeDoc(draft: Draft, next: ContractDoc): void {
  const doc = draft.dayMarks();
  doc.schema = next.schema;
  doc.seq = next.seq;
  doc.marks = next.marks.map(markRecord);
  draft.touch("dayMarks");
}

function markOf(draft: Draft, ref: DayRef, kind: "done" | "skip"): PlanOutcome {
  const date = today(draft);
  const key = keyOf(ref, date);
  const contract = toContract(draft.dayMarks());
  const existing = findMark(contract, key);
  if (existing !== null && existing.kind === kind) {
    return { ok: true, batch: null, extras: {} };
  }
  const mark: DayMark = {
    kind,
    table: ref.table,
    recordId: ref.recordId,
    actId: ref.actId,
    time: existing !== null ? existing.time : null,
    date,
    at: draft.ctx.clock.storageIso(draft.ctx.now),
    prev: existing !== null ? existing.prev : {},
  };
  writeDoc(draft, appendMark(contract, mark));
  const action = kind === "done" ? "check" : "skip";
  return {
    ok: true,
    batch: draft.batch({
      type: "day_mark",
      recordId: ref.recordId,
      before: {},
      after: markRecord(mark),
      extra: { action, table: ref.table, actId: ref.actId, date },
    }),
    extras: {},
  };
}

export function planDayCheck(draft: Draft, op: Extract<Op, { kind: "day.check" }>): PlanOutcome {
  return markOf(draft, op.ref, "done");
}

export function planDaySkip(draft: Draft, op: Extract<Op, { kind: "day.skip" }>): PlanOutcome {
  return markOf(draft, op.ref, "skip");
}

export function planDayUndo(draft: Draft, op: Extract<Op, { kind: "day.undo" }>): PlanOutcome {
  const date = today(draft);
  const key = keyOf(op.ref, date);
  const contract = toContract(draft.dayMarks());
  const existing = findMark(contract, key);
  if (existing === null || existing.kind !== op.mark) {
    return { ok: false, error: { code: "not_found" } };
  }
  writeDoc(draft, removeMark(contract, key).doc);
  return {
    ok: true,
    batch: draft.batch({
      type: "day_mark",
      recordId: op.ref.recordId,
      before: markRecord(existing),
      after: {},
      extra: { action: "undo", table: op.ref.table, actId: op.ref.actId, date },
    }),
    extras: {},
  };
}
