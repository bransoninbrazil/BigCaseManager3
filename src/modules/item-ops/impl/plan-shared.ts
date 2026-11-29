/** item-ops 计划共用：草稿（锁内快照 → 改后文件）、校验、日志行、旧状态、编号输入。纯函数，不碰 IO。 */
import type { Batch, BatchEntry, DiskRecord, FileKey, Snapshot } from "../../repo/contract";
import type { ApplyResult, Case, ErrorCode, Item, StoreError, Status } from "../../store/contract";
import type { TimezonePort } from "../../timezone/contract";
import type { IdPort } from "../contract";
import type { CatalogNode } from "../../schema/contract";
import { FILES } from "../../repo/contract";
import { parseItem, parseTable, parseTrash } from "../../schema/contract";
import { encodeJournalLine } from "../../journal-lite/contract";
import { createCatalogStore } from "../../catalog-store/contract";
import { LEGACY_OLD_STATUS, NAME_MAX_LENGTH, RESERVED_NAMES, URGENT_OLD_STATUS } from "../constants";

export interface PlanCtx { clock: TimezonePort; ids: IdPort; now: Date; purgedFile?: string }
type Ok = Extract<ApplyResult, { ok: true }>;
export type Extras = Pick<Ok, "created" | "trashId" | "restored" | "notices" | "previous" | "stage" | "affected" | "purged" | "imported">;
/** batch=null：合法但无需写（如 case.create 同名复用）。 */
export type PlanOutcome = { ok: false; error: StoreError } | { ok: true; batch: Batch | null; extras: Extras };
export type Rec = DiskRecord & Record<string, unknown>;
export interface TableDoc { seq: number; records: Rec[]; [key: string]: unknown }
export interface TrashDoc { schema: "bigcase-trash/v1"; seq: number; entries: Record<string, unknown>[]; [key: string]: unknown }
export interface DayMarksDoc { schema: "bigcase-day-marks/v1"; seq: number; marks: Record<string, unknown>[]; [key: string]: unknown }
export interface CaseOrderDoc { schema: "bigcase-case-order/v1"; seq: number; ids: string[]; [key: string]: unknown }
export interface RoutineOrderDoc { schema: "bigcase-routine-order/v1"; seq: number; ids: string[]; [key: string]: unknown }
export interface DailyOrderDoc { schema: "bigcase-daily-order/v1"; seq: number; groups: string[]; items: Record<string, string[]>; [key: string]: unknown }
export interface ExcelLocalDoc { schema: "bigcase-excel-local/v1"; seq: number; abbrOnly: Record<string, true>; [key: string]: unknown }
export interface PeopleLocalPerson { person_id: string; name: string; aliases: string[]; status: "active" | "inactive"; log_ids: string[]; [key: string]: unknown }
export interface PeopleLocalGroup { group_id: string; name: string; members: string[]; active: boolean; [key: string]: unknown }
export interface PeopleLocalDoc { schema: "bigcase-people-local/v1"; seq: number; people: PeopleLocalPerson[]; groups: PeopleLocalGroup[]; removed: string[]; last_scan?: { names: string[]; unrecognized: string[]; ts: string }; [key: string]: unknown }

/** 计划内部用：抛出即整单失败（plan.ts 捕获转 PlanOutcome）。 */
export class PlanFailure { constructor(readonly error: StoreError) {} }
export function fail(code: Exclude<ErrorCode, "need_restore_status">, field?: string): never {
  throw new PlanFailure(field === undefined ? { code } : { code, field });
}

/** 锁内快照上的改写草稿：读出的 JSON 是副本；put 过的文件才进 batch，seq = 锁内 seq + 1。 */
export class Draft {
  private readonly docs = new Map<FileKey, unknown>();
  private readonly dirty = new Set<FileKey>();
  private journalCount = 0;
  private journalParts: { day: string; line: string }[] = [];
  private extraAppends: NonNullable<Batch["appends"]> = [];
  origin: "ui" | "order" = "ui";
  orderId?: string;
  orderSource?: string;
  constructor(readonly locked: Snapshot, readonly ctx: PlanCtx) {}

  private text(key: FileKey): string | null {
    const text = this.locked.files[key]?.text ?? null;
    const sequenced = FILES[key]?.sequenced !== false;
    if (sequenced && text !== null && (this.locked.seq[key] ?? null) === null) fail("parse_failed", key);
    return text;
  }
  private table(key: "pending" | "daily" | "routine"): TableDoc {
    const cached = this.docs.get(key);
    if (cached !== undefined) return cached as TableDoc;
    const text = this.text(key);
    let doc: TableDoc = { seq: 0, fields: [], records: [] };
    if (text !== null) {
      const parsed = parseTable(text, FILES[key].relative);
      if (!parsed.ok) fail("parse_failed", key);
      doc = parsed.value as unknown as TableDoc;
    }
    this.docs.set(key, doc);
    return doc;
  }
  pending(): TableDoc { return this.table("pending"); }
  daily(): TableDoc { return this.table("daily"); }
  routine(): TableDoc { return this.table("routine"); }
  trash(): TrashDoc {

    const cached = this.docs.get("trash");
    if (cached !== undefined) return cached as TrashDoc;
    const text = this.text("trash");
    let doc: TrashDoc;
    if (text === null) doc = { schema: "bigcase-trash/v1", seq: 0, entries: [] };
    else {
      if (!parseTrash(text).ok) fail("parse_failed", "trash");
      doc = JSON.parse(text) as TrashDoc;
    }
    this.docs.set("trash", doc);
    return doc;
  }
  dayMarks(): DayMarksDoc {
    const cached = this.docs.get("dayMarks");
    if (cached !== undefined) return cached as DayMarksDoc;
    const text = this.text("dayMarks");
    let doc: DayMarksDoc;
    if (text === null) doc = { schema: "bigcase-day-marks/v1", seq: 0, marks: [] };
    else {
      const parsed = parseJsonObject(text);
      if (parsed === null || parsed["schema"] !== "bigcase-day-marks/v1" || !Array.isArray(parsed["marks"])) fail("parse_failed", "dayMarks");
      doc = parsed as unknown as DayMarksDoc;
    }
    this.docs.set("dayMarks", doc);
    return doc;
  }

  caseOrder(): CaseOrderDoc {
    const cached = this.docs.get("caseOrder");
    if (cached !== undefined) return cached as CaseOrderDoc;
    const text = this.text("caseOrder");
    let doc: CaseOrderDoc;
    if (text === null) doc = { schema: "bigcase-case-order/v1", seq: 0, ids: [] };
    else {
      const parsed = parseJsonObject(text);
      if (parsed === null || parsed["schema"] !== "bigcase-case-order/v1" || !Array.isArray(parsed["ids"])) fail("parse_failed", "caseOrder");
      doc = parsed as unknown as CaseOrderDoc;
    }
    this.docs.set("caseOrder", doc);
    return doc;
  }
  routineOrder(): RoutineOrderDoc {
    const cached = this.docs.get("routineOrder");
    if (cached !== undefined) return cached as RoutineOrderDoc;
    const text = this.text("routineOrder");
    let doc: RoutineOrderDoc;
    if (text === null) doc = { schema: "bigcase-routine-order/v1", seq: 0, ids: [] };
    else {
      const parsed = parseJsonObject(text);
      if (parsed === null || parsed["schema"] !== "bigcase-routine-order/v1" || !Array.isArray(parsed["ids"])) fail("parse_failed", "routineOrder");
      doc = parsed as unknown as RoutineOrderDoc;
    }
    this.docs.set("routineOrder", doc);
    return doc;
  }
  dailyOrder(): DailyOrderDoc {
    const cached = this.docs.get("dailyOrder");
    if (cached !== undefined) return cached as DailyOrderDoc;
    const text = this.text("dailyOrder");
    let doc: DailyOrderDoc;
    if (text === null) doc = { schema: "bigcase-daily-order/v1", seq: 0, groups: [], items: {} };
    else {
      const parsed = parseJsonObject(text);
      if (parsed === null || parsed["schema"] !== "bigcase-daily-order/v1" || !Array.isArray(parsed["groups"]) || typeof parsed["items"] !== "object" || parsed["items"] === null) fail("parse_failed", "dailyOrder");
      doc = parsed as unknown as DailyOrderDoc;
    }
    this.docs.set("dailyOrder", doc);
    return doc;
  }
  excelLocal(): ExcelLocalDoc {
    const cached = this.docs.get("excelLocal");
    if (cached !== undefined) return cached as ExcelLocalDoc;
    const text = this.text("excelLocal");
    let doc: ExcelLocalDoc;
    if (text === null) doc = { schema: "bigcase-excel-local/v1", seq: 0, abbrOnly: {} };
    else {
      const parsed = parseJsonObject(text);
      if (parsed === null || parsed["schema"] !== "bigcase-excel-local/v1" || typeof parsed["abbrOnly"] !== "object" || parsed["abbrOnly"] === null || Array.isArray(parsed["abbrOnly"])) fail("parse_failed", "excelLocal");
      const abbrRaw = parsed["abbrOnly"] as Record<string, unknown>;
      const abbrOnly: Record<string, true> = {};
      for (const [key, value] of Object.entries(abbrRaw)) {
        if (value === true) abbrOnly[key] = true;
      }
      doc = { schema: "bigcase-excel-local/v1", seq: typeof parsed["seq"] === "number" ? parsed["seq"] : 0, abbrOnly };
    }
    this.docs.set("excelLocal", doc);
    return doc;
  }
  peopleLocal(): PeopleLocalDoc {
    const cached = this.docs.get("peopleLocal");
    if (cached !== undefined) return cached as PeopleLocalDoc;
    const text = this.text("peopleLocal");
    let doc: PeopleLocalDoc;
    if (text === null) doc = { schema: "bigcase-people-local/v1", seq: 0, people: [], groups: [], removed: [] };
    else {
      const parsed = parseJsonObject(text);
      if (parsed === null || parsed["schema"] !== "bigcase-people-local/v1") fail("parse_failed", "peopleLocal");
      const people = Array.isArray(parsed["people"]) ? parsed["people"] as PeopleLocalDoc["people"] : [];
      const groups = Array.isArray(parsed["groups"]) ? parsed["groups"] as PeopleLocalDoc["groups"] : [];
      const removed = Array.isArray(parsed["removed"]) ? (parsed["removed"] as unknown[]).filter((x): x is string => typeof x === "string") : [];
      doc = { ...parsed, schema: "bigcase-people-local/v1", seq: typeof parsed["seq"] === "number" ? parsed["seq"] : 0, people, groups, removed };
    }
    this.docs.set("peopleLocal", doc);
    return doc;
  }
    /** categories.json / catalog.json：缺文件时用 fresh 起一份（expectSeq=null）。 */
  json(key: "categories" | "catalog", fresh: () => Record<string, unknown>): Record<string, unknown> {
    const cached = this.docs.get(key);
    if (cached !== undefined) return cached as Record<string, unknown>;
    const text = this.text(key);
    const doc = text === null ? fresh() : parseJsonObject(text);
    if (doc === null) fail("parse_failed", key);
    this.docs.set(key, doc);
    return doc;
  }
  raw(key: FileKey): string | null { return this.locked.files[key]?.text ?? null; }
  touch(key: FileKey): void { this.dirty.add(key); }

  entries(): BatchEntry[] {
    const out: BatchEntry[] = [];
    for (const key of this.dirty) {
      const doc = this.docs.get(key) as { seq: number };
      const existing = this.locked.files[key]?.text != null;
      const sequenced = FILES[key]?.sequenced !== false;
      if (!sequenced) {
        const prev = typeof doc.seq === "number" ? doc.seq : 0;
        doc.seq = existing ? prev + 1 : Math.max(prev, 1);
        out.push({ key, expectSeq: existing ? prev : null, text: JSON.stringify(doc, null, 2) });
        continue;
      }
      const expectSeq = this.locked.files[key]?.text == null ? null : this.locked.seq[key] ?? null;
      doc.seq = (expectSeq ?? 0) + 1;
      out.push({ key, expectSeq, text: JSON.stringify(doc, null, 2) });
    }
    return out;
  }

  /** 收尾：恰好一行日志（journal-lite 正式编码，按存储时区分日）。 */
  batch(line: JournalSpec, appends?: Batch["appends"]): Batch {
    const { clock, ids, now } = this.ctx;
    const actionId = `act-${ids.createId()}`;
    this.journalCount += 1;
    const seq = (this.locked.seq.actions ?? 0) + this.journalCount;
    const origin = line.origin ?? this.origin;
    const body = {
      action_id: actionId,
      base_snapshot: { name: "tables", generated_at: clock.storageIso(now) },
      table: "pending" as const,
      ...(line.recordId !== undefined ? { record_id: line.recordId } : {}),
      type: line.type, before: line.before, after: line.after, source: "plugin" as const, origin,
      ...(origin === "order" || this.orderId !== undefined ? { order_id: line.order_id ?? this.orderId, order_source: line.order_source ?? this.orderSource } : {}),
      ...(line.extra ?? {}),
    };
    const encoded = encodeJournalLine(body, now, seq, clock);
    this.journalParts.push(encoded);
    if (appends !== undefined && appends.length > 0) this.extraAppends = [...this.extraAppends, ...appends];
    const journal = { day: this.journalParts[0]!.day, line: this.journalParts.map((p) => p.line).join("") };
    return { actionId, entries: this.entries(), journal, ...(this.extraAppends.length > 0 ? { appends: this.extraAppends } : {}) };
  }
}

export interface JournalSpec {
  type: string;
  recordId?: string; before: Record<string, unknown>; after: Record<string, unknown>; extra?: Record<string, unknown>;
  origin?: "ui" | "order"; order_id?: string; order_source?: string;
}

export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null;
  } catch { return null; }
}

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function findIndex(doc: TableDoc, recordId: string): number {
  return doc.records.findIndex((r) => r.record_id === recordId);
}

export function asItem(rec: Rec | undefined): Item | null {
  if (rec === undefined) return null;
  const p = parseItem(rec);
  return p.ok && "recordId" in p.value ? p.value : null;
}
export function asCase(rec: Rec | undefined): Case | null {
  if (rec === undefined) return null;
  const p = parseItem(rec);
  return p.ok && !("recordId" in p.value) ? p.value : null;
}

/** 现有、未归档的事项（不是大事项），否则 not_found。 */
export function liveItem(doc: TableDoc, recordId: string): { index: number; rec: Rec; item: Item } {
  const index = findIndex(doc, recordId);
  const rec = doc.records[index];
  const item = asItem(rec);
  if (rec === undefined || item === null || item.archived) fail("not_found", "recordId");
  return { index, rec, item };
}
export function liveCase(doc: TableDoc, caseId: string): { index: number; rec: Rec; kase: Case } {
  const index = findIndex(doc, caseId);
  const rec = doc.records[index];
  const kase = asCase(rec);
  if (rec === undefined || kase === null || kase.archived) fail("not_found", "caseId");
  return { index, rec, kase };
}
export function childrenOf(doc: TableDoc, caseId: string): Rec[] {
  return doc.records.filter((r) => { const it = asItem(r); return it !== null && it.caseId === caseId; });
}

export function legacyOldStatus(status: Status, urgent: boolean): string {
  if (status === "进行中" && urgent) return URGENT_OLD_STATUS;
  return LEGACY_OLD_STATUS[status] ?? "";
}

export function catalogNodes(draft: Draft): readonly CatalogNode[] {
  return createCatalogStore(draft.raw("categories"), draft.raw("catalog")).read().nodes;
}
export function nodeOf(draft: Draft, primary: string): CatalogNode {
  const node = catalogNodes(draft).find((n) => n.primary === primary);
  if (node === undefined) fail("invalid_primary", "primary");
  return node;
}
export function checkLabels(draft: Draft, primary: string, secondary: string): void {
  const node = nodeOf(draft, primary);
  if (secondary.trim() === "" || !node.secondaries.includes(secondary)) fail("invalid_secondary", "secondary");
}

/** 新二级/简称名字：空、保留名、超长 → validation_failed(name)。返回 trim 后的名字。 */
export function checkNewName(name: string): string {
  const n = name.trim();
  if (n === "" || RESERVED_NAMES.includes(n) || [...n].length > NAME_MAX_LENGTH) fail("validation_failed", "name");
  return n;
}

/** 编号扫描范围：表内全部记录 + trash.json 里各 entry 的 records（防恢复撞号）。 */
export function numberingPool(draft: Draft): DiskRecord[] {
  const pool: DiskRecord[] = [...draft.pending().records];
  for (const e of draft.trash().entries) {
    const recs = e["records"];
    if (typeof recs === "object" && recs !== null) for (const r of Object.values(recs)) if (typeof r === "object" && r !== null) pool.push(r as DiskRecord);
  }
  return pool;
}

/** 记录列 → 日志用 before/after（只列有改动的列）。 */
export function diffColumns(before: Rec, after: Rec): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) { b[k] = before[k] ?? null; a[k] = after[k] ?? null; }
  }
  return { before: b, after: a };
}

export function trashEntry(draft: Draft, base: Record<string, unknown>): Record<string, unknown> {
  return { trashId: `trash_${draft.ctx.ids.createId()}`, deletedAt: draft.ctx.clock.storageIso(draft.ctx.now), ...base };
}
