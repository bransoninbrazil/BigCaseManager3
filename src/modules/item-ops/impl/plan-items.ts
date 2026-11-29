/** 事项 op：item.create / update / complete / uncomplete / delete → Batch（纯函数）。 */
import type { ItemInput, Op, OpenStatus, Status } from "../../store/contract";
import type { Draft, Extras, PlanOutcome, Rec, TableDoc } from "./plan-shared"; // 审合时改（A）
import { allocateNumber } from "./number";
import { nextDueByRhythm } from "./rhythm";
import { ARCHIVED_OLD_STATUS, KIND_DISK, RESTORE_CHOICES } from "../constants";
import {
  PlanFailure, asCase, asItem, clone, diffColumns, fail, findIndex, legacyOldStatus, liveItem,
  nodeOf, numberingPool, trashEntry,
} from "./plan-shared";
import { botNamesOf, isAbbrOnly, isBotOwners, itemSnapshot, markIfAbbrOnly, partsOf, splitTitle, titleOf, validate, writeAbbrOnly } from "./plan-item-title";

type OpOf<K extends Op["kind"]> = Extract<Op, { kind: K }>;
type FollowNotice = { code: "follow_case" | "row_will_leave" };

export function statusColumns(status: Status, urgent: boolean, prevDone: unknown, now: string): Record<string, unknown> {
  return { 状态: [status], 旧状态: legacyOldStatus(status, urgent), 完成时间: status === "完成" ? (prevDone ?? now) : null };
}

export function columnsOf(input: ItemInput, labels: { primary: string; secondary: string }): Record<string, unknown> {
  return {
    标题: titleOf(input.short, input.work), 负责人: [...input.owners], 协助人: [...input.helpers],
    一级标签: [labels.primary], 二级标签: [labels.secondary], 父事项: input.caseId === null ? [] : [{ id: input.caseId }],
    计划完成时间: input.due, 事项目标完成时间: input.target, 跟进节奏: input.rhythm, 备注: input.note,
    任务属性: [KIND_DISK[input.kind]], urgent: input.urgent,
  };
}

export function planCreate(draft: Draft, op: OpOf<"item.create">): PlanOutcome {
  const input = op.input;
  const v = validate(draft, input, true);
  const doc = draft.pending();
  const code = nodeOf(draft, v.primary).code;
  const number = code === "" && v.caseNumber === null ? "" : allocateNumber(numberingPool(draft), code, v.caseNumber);
  const now = draft.ctx.clock.storageIso(draft.ctx.now);
  const recordId = draft.ctx.ids.createId();
  const rec: Rec = Object.assign({ record_id: recordId }, columnsOf(input, v), { 事项编号: number, 层级: ["事项"] },
    statusColumns(input.status, input.urgent, null, now), { 创建时间: now, archived: false });
  doc.records.push(rec);
  draft.touch("pending");
  markIfAbbrOnly(draft, recordId, input.short, input.work);
  const { record_id: _id, ...after } = rec;
  const batch = draft.batch({ type: "create", recordId, before: {}, after });
  return { ok: true, batch, extras: { created: { recordId }, ...(v.notices.length > 0 ? { notices: v.notices } : {}) } };
}

export function planMove(draft: Draft, op: OpOf<"item.move">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  const split = splitTitle(item.name);
  const current: ItemInput = {
    kind: item.kind, short: split.short, work: split.work, caseId: item.caseId, primary: item.primary, secondary: item.secondary,
    owners: item.owners, helpers: item.helpers, due: item.due, target: item.target, rhythm: item.rhythm,
    status: item.status, note: item.note, urgent: item.urgent,
  };
  const to = op.to;
  const patch: Partial<ItemInput> = { caseId: to.caseId, primary: to.primary, secondary: to.secondary };
  if ("due" in op) patch.due = op.due ?? null;
  const merged: ItemInput = { ...current, ...patch };
  const caseChanged = to.caseId !== item.caseId;
  const v = validate(draft, merged, caseChanged);
  const cols = columnsOf(merged, v);
  const next = clone(rec);
  next["父事项"] = cols["父事项"];
  next["一级标签"] = cols["一级标签"];
  next["二级标签"] = cols["二级标签"];
  if ("due" in op) next["计划完成时间"] = cols["计划完成时间"];
  const d = diffColumns(rec, next);
  if (Object.keys(d.after).length === 0) fail("unchanged");
  const prevCase = item.caseId === null ? null : asCase(doc.records[findIndex(doc, item.caseId)]);
  const previous = {
    primary: prevCase !== null ? prevCase.primary : item.primary,
    secondary: prevCase !== null ? prevCase.secondary : item.secondary,
    caseId: item.caseId,
    due: item.due,
  };
  doc.records[index] = next;
  draft.touch("pending");
  const batch = draft.batch({ type: "update", recordId: item.recordId, before: d.before, after: d.after, extra: { action: "move" } });
  const extras: Extras = { previous };
  if (v.notices.length > 0) extras.notices = v.notices;
  return { ok: true, batch, extras };
}

export function planUpdate(draft: Draft, op: OpOf<"item.update">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  const abbrWas = isAbbrOnly(draft, item.recordId);
  const split = partsOf(item.name, abbrWas);
  const current: ItemInput = {
    kind: item.kind, short: split.short, work: split.work, caseId: item.caseId, primary: item.primary, secondary: item.secondary,
    owners: item.owners, helpers: item.helpers, due: item.due, target: item.target, rhythm: item.rhythm,
    status: item.status, note: item.note, urgent: item.urgent,
  };
  const p = op.patch;
  const merged: ItemInput = { ...current, ...p };
  const caseChanged = "caseId" in p && p.caseId !== item.caseId;
  if (item.caseId !== null && !caseChanged && ("primary" in p || "secondary" in p)) fail("case_labels_locked", "primary");
  const v = validate(draft, merged, caseChanged);
  const cols = columnsOf(merged, v);
  const next = clone(rec);
  const keep = (k: string, touched: boolean) => { if (touched) next[k] = cols[k]; };
  keep("标题", "short" in p || "work" in p);
  keep("负责人", "owners" in p); keep("协助人", "helpers" in p); keep("父事项", caseChanged);
  keep("计划完成时间", "due" in p); keep("事项目标完成时间", "target" in p); keep("跟进节奏", "rhythm" in p);
  keep("备注", "note" in p); keep("任务属性", "kind" in p); keep("urgent", "urgent" in p);
  const labelsTouched = caseChanged || "primary" in p || "secondary" in p;
  keep("一级标签", labelsTouched); keep("二级标签", labelsTouched);
  if ("status" in p && p.status !== item.status) Object.assign(next, statusColumns(merged.status, merged.urgent, null, draft.ctx.clock.storageIso(draft.ctx.now)));
  // 改挂大事项不重发编号（任务单未要求；编号保持稳定，见回报）
  // 跟进频率列不在 keep 列表里，更新不会改、清或补写该列。
  const d = diffColumns(rec, next);
  if (Object.keys(d.after).length === 0) fail("unchanged");
  doc.records[index] = next;
  draft.touch("pending");
  if ("short" in p || "work" in p) markIfAbbrOnly(draft, item.recordId, merged.short, merged.work);
  const prevCase = item.caseId === null ? null : asCase(doc.records[findIndex(doc, item.caseId)]);
  const previous = {
    primary: prevCase !== null ? prevCase.primary : item.primary,
    secondary: prevCase !== null ? prevCase.secondary : item.secondary,
    caseId: item.caseId,
    due: item.due,
    item: itemSnapshot(item, abbrWas),
  };
  const notices: FollowNotice[] = [];
  if (v.notices.length > 0 && labelsTouched) notices.push(...v.notices);
  if ("owners" in p && isBotOwners(merged.owners, botNamesOf(draft))) notices.push({ code: "row_will_leave" });
  const batch = draft.batch({ type: "update", recordId: item.recordId, before: d.before, after: d.after });
  const extras = { previous, ...(notices.length > 0 ? { notices } : {}) };
  return { ok: true, batch, extras };
}

export function planPostpone(draft: Draft, op: OpOf<"item.postpone">): PlanOutcome {
  const due = op.due === null ? null : op.due.trim();
  if (due === "") fail("due_required", "due");
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  if (item.due === due) fail("unchanged");
  const before = clone(rec);
  const next = clone(rec);
  next["计划完成时间"] = due;
  const d = diffColumns(before, next);
  doc.records[index] = next;
  draft.touch("pending");
  const batch = draft.batch({ type: "update", recordId: item.recordId, before: d.before, after: d.after, extra: { action: "postpone" } });
  const prevCase = item.caseId === null ? null : asCase(doc.records[findIndex(doc, item.caseId)]);
  const previous = {
    primary: prevCase !== null ? prevCase.primary : item.primary,
    secondary: prevCase !== null ? prevCase.secondary : item.secondary,
    caseId: item.caseId,
    due: item.due,
  };
  return { ok: true, batch, extras: { previous } };
}

export function planArchive(draft: Draft, op: OpOf<"item.archive">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  const next = clone(rec);
  next["archived"] = true;
  const d = diffColumns(rec, next);
  doc.records[index] = next;
  draft.touch("pending");
  const batch = draft.batch({ type: "update", recordId: item.recordId, before: d.before, after: d.after, extra: { action: "archive" } });
  return { ok: true, batch, extras: {} };
}

export function planUnarchive(draft: Draft, op: OpOf<"item.unarchive">): PlanOutcome {
  const doc = draft.pending();
  const index = findIndex(doc, op.ref.recordId);
  const rec = index < 0 ? undefined : doc.records[index];
  if (rec === undefined) fail("not_found", "recordId");
  const item = asItem(rec);
  if (item === null) fail("not_found", "recordId");
  if (rec["旧状态"] === ARCHIVED_OLD_STATUS) fail("not_found", "recordId");
  if (!item.archived) fail("unchanged");
  const next = clone(rec);
  next["archived"] = false;
  const d = diffColumns(rec, next);
  doc.records[index] = next;
  draft.touch("pending");
  const batch = draft.batch({ type: "update", recordId: item.recordId, before: d.before, after: d.after, extra: { action: "unarchive" } });
  return { ok: true, batch, extras: {} };
}

function stripAll(s: string): string {
  return s.replace(/\s+/g, "");
}

function chainKeyOf(item: ReturnType<typeof asItem>): string {
  if (item === null) return "";
  const { short } = splitTitle(item.name);
  const label = short === "" ? item.name : short;
  if (item.caseId !== null) return stripAll(item.caseId + "|" + label);
  return stripAll(item.primary + "|" + item.secondary + "|" + label);
}

export function planSetWhole(draft: Draft, op: OpOf<"item.setWhole">): PlanOutcome {
  const doc = draft.pending();
  const { item: refItem } = liveItem(doc, op.ref.recordId);
  const key = chainKeyOf(refItem);
  const now = draft.ctx.now;
  const at = draft.ctx.clock.storageIso(now);
  const day = draft.ctx.clock.storageDay(now);
  const members: { index: number; rec: Rec; item: NonNullable<ReturnType<typeof asItem>> }[] = [];
  for (let i = 0; i < doc.records.length; i += 1) {
    const rec = doc.records[i];
    if (rec === undefined) continue;
    const item = asItem(rec);
    if (item === null) continue;
    if (item.archived) continue;
    if (item.status === "完成" || item.status === "取消") continue;
    if (chainKeyOf(item) !== key) continue;
    members.push({ index: i, rec, item });
  }
  if (members.length === 0) return fail("unchanged");
  const affected: string[] = [];
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const m of members) {
    const prevStatus = m.rec["状态"] ?? null;
    const prevDone = m.rec["完成时间"] ?? null;
    const prevOld = m.rec["旧状态"];
    const cols = statusColumns(op.status, m.item.urgent, prevDone, at);
    const next = clone(m.rec);
    for (const [k, v] of Object.entries(cols)) next[k] = v;
    doc.records[m.index] = next;
    if (op.status === "完成") {
      const prev: Record<string, unknown> = { 状态: clone(prevStatus), 完成时间: prevDone };
      if (prevOld !== undefined) prev["旧状态"] = clone(prevOld);
      draft.dayMarks().marks.push({ kind: "done", table: "pending", recordId: m.item.recordId, actId: null, time: null, date: day, at, prev });
    }
    affected.push(m.item.recordId);
    before[m.item.recordId] = { 状态: clone(prevStatus), 完成时间: clone(prevDone) };
    after[m.item.recordId] = { 状态: clone(next["状态"] ?? null), 完成时间: clone(next["完成时间"] ?? null) };
  }
  draft.touch("pending");
  if (op.status === "完成") draft.touch("dayMarks");
  const batch = draft.batch({ type: "set_status", before, after, extra: { action: "whole", item_ids: affected } });
  return { ok: true, batch, extras: { affected } };
}

export function planComplete(draft: Draft, op: OpOf<"item.complete">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  if (item.status === "完成") fail("unchanged");
  const { clock, now } = draft.ctx;
  const at = clock.storageIso(now);
  const next = { ...clone(rec), 状态: ["完成"], 完成时间: at, 旧状态: "完结" } as Rec;
  doc.records[index] = next;
  draft.touch("pending");
  const prev: Record<string, unknown> = { 状态: clone(rec["状态"] ?? null), 完成时间: rec["完成时间"] ?? null };
  if (rec["旧状态"] !== undefined) prev["旧状态"] = rec["旧状态"];
  draft.dayMarks().marks.push({ kind: "done", table: "pending", recordId: item.recordId, actId: null, time: null, date: clock.storageDay(now), at, prev });
  draft.touch("dayMarks");
  const d = diffColumns(rec, next);
  return { ok: true, batch: draft.batch({ type: "complete", recordId: item.recordId, before: d.before, after: d.after }), extras: {} };
}
export function planCompleteStage(draft: Draft, op: OpOf<"item.completeStage">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  if (item.status === "完成") fail("unchanged");
  const { clock, now } = draft.ctx;
  const at = clock.storageIso(now);
  const next = { ...clone(rec), 状态: ["完成"], 完成时间: at, 旧状态: "完结" } as Rec;
  doc.records[index] = next;
  draft.touch("pending");
  const prev: Record<string, unknown> = { 状态: clone(rec["状态"] ?? null), 完成时间: rec["完成时间"] ?? null };
  if (rec["旧状态"] !== undefined) prev["旧状态"] = rec["旧状态"];
  draft.dayMarks().marks.push({ kind: "done", table: "pending", recordId: item.recordId, actId: null, time: null, date: clock.storageDay(now), at, prev });
  draft.touch("dayMarks");
  const rhythm = op.next?.rhythm !== undefined ? op.next.rhythm : item.rhythm;
  const ended = rhythm === null || rhythm.trim() === "" || rhythm.trim() === "完成";
  if (ended) {
    const d = diffColumns(rec, next);
    return { ok: true, batch: draft.batch({ type: "complete", recordId: item.recordId, before: d.before, after: d.after, extra: { action: "stage" } }), extras: { stage: { ended: true } } };
  }
  const due = resolveStageDue(draft, op, rhythm, item.due);
  const split = splitTitle(item.name);
  const work = op.next?.work !== undefined ? op.next.work : split.work;
  const recordId = draft.ctx.ids.createId();
  const code = nodeOf(draft, item.primary).code;
  const caseNumber = item.caseId === null ? null : caseNumberOf(doc, item.caseId);
  const number = code === "" && caseNumber === null ? "" : allocateNumber(numberingPool(draft), code, caseNumber);
  const stageRec: Rec = Object.assign({ record_id: recordId }, columnsOf({
    short: split.short, work, caseId: item.caseId, primary: item.primary, secondary: item.secondary,
    owners: item.owners, helpers: item.helpers, due, target: item.target, rhythm, note: "",
    kind: item.kind, urgent: false, status: "未开始",
  }, { primary: item.primary, secondary: item.secondary }), { 事项编号: number, 层级: ["事项"] },
    statusColumns("未开始", false, null, at), { 创建时间: at, archived: false });
  doc.records.push(stageRec);
  draft.touch("pending");
  const d = diffColumns(rec, next);
  const batch = draft.batch({ type: "complete", recordId: item.recordId, before: d.before, after: d.after, extra: { action: "stage", next_record_id: recordId } });
  return { ok: true, batch, extras: { created: { recordId }, stage: { ended: false } } };
}
function resolveStageDue(draft: Draft, op: OpOf<"item.completeStage">, rhythm: string, prevDue: string | null): string {
  const given = op.next?.due;
  if (given !== undefined && given !== null && given !== "") return given;
  const fromDay = draft.ctx.clock.storageDay(draft.ctx.now);
  const r = nextDueByRhythm(rhythm, fromDay, prevDue);
  if (r.kind !== "date") fail("due_required", "next.due");
  return r.due;
}
function caseNumberOf(doc: TableDoc, caseId: string): string | null {
  const c = asCase(doc.records[findIndex(doc, caseId)]);
  return c === null ? null : c.number;
}

/** actions 里最后一条 type=complete 的 before.状态（快照里只有在 actions 文本可读时才有）。 */
function statusFromActions(text: string | null, recordId: string): unknown {
  if (text === null) return undefined;
  let found: unknown;
  for (const line of text.split("\n")) {
    try {
      const v = JSON.parse(line) as { type?: unknown; record_id?: unknown; before?: Record<string, unknown> };
      if (v.type === "complete" && v.record_id === recordId && v.before && "状态" in v.before) found = v.before["状态"];
    } catch { /* 坏行跳过 */ }
  }
  return found;
}

export function planUncomplete(draft: Draft, op: OpOf<"item.uncomplete">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  if (item.status !== "完成") fail("unchanged");
  const next = clone(rec);
  const marks = draft.dayMarks().marks;
  let markAt = -1;
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i]!;
    if (m["kind"] === "done" && m["recordId"] === item.recordId && (m["table"] ?? "pending") === "pending" && typeof m["prev"] === "object" && m["prev"] !== null) { markAt = i; break; }
  }
  if (markAt >= 0) {
    const prev = marks[markAt]!["prev"] as Record<string, unknown>;
    next["状态"] = clone(prev["状态"]);
    next["旧状态"] = typeof prev["旧状态"] === "string" ? prev["旧状态"] : legacyOldStatus(asStatus(prev["状态"]), item.urgent);
    marks.splice(markAt, 1);
    draft.touch("dayMarks");
  } else {
    const fromLog = statusFromActions(draft.raw("actions"), item.recordId);
    const restore: OpenStatus | undefined = fromLog !== undefined ? asOpen(asStatus(fromLog)) : op.restoreTo;
    if (restore === undefined) {
      throw new PlanFailure({ code: "need_restore_status", field: "status", choices: RESTORE_CHOICES });
    }
    if (!(RESTORE_CHOICES as readonly string[]).includes(restore)) fail("validation_failed", "status");
    next["状态"] = [restore];
    next["旧状态"] = legacyOldStatus(restore, item.urgent);
  }
  next["完成时间"] = null;
  doc.records[index] = next;
  draft.touch("pending");
  const d = diffColumns(rec, next);
  return { ok: true, batch: draft.batch({ type: "set_status", recordId: item.recordId, before: d.before, after: d.after }), extras: {} };
}

function asStatus(raw: unknown): Status {
  const s = typeof raw === "string" ? raw : Array.isArray(raw) && typeof raw[0] === "string" ? raw[0] : "";
  return (["未开始", "进行中", "延期", "完成", "取消"] as const).find((x) => x === s) ?? "进行中";
}
function asOpen(s: Status): OpenStatus { return s === "完成" || s === "取消" ? "进行中" : s; }

export function planDelete(draft: Draft, op: OpOf<"item.delete">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);
  const before = clone(rec);
  doc.records[index] = { ...clone(rec), archived: true, 旧状态: ARCHIVED_OLD_STATUS } as Rec;
  draft.touch("pending");
  const entry = trashEntry(draft, {
    kind: "item", type: KIND_DISK[item.kind], originalIndex: index, caseId: item.caseId, itemIds: [item.recordId], records: { [item.recordId]: before },
  });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  writeAbbrOnly(draft, item.recordId, false);
  const trashId = entry["trashId"] as string;
  const batch = draft.batch({ type: "delete", recordId: item.recordId, before: { archived: false, 旧状态: rec["旧状态"] ?? null }, after: { archived: true, 旧状态: ARCHIVED_OLD_STATUS }, extra: { trash_id: trashId } });
  return { ok: true, batch, extras: { trashId } };
}
