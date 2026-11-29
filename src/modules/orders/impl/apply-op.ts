/** 把一条排单转成已有 item-ops / people.*；delete 一律 invalid；身份字段拒电话/邮箱/open_id。 */
import type { ItemInput, Op, Status } from "../../store/contract";
import type { Snapshot } from "../../repo/contract";
import { Draft, planOnDraft, type PlanOutcome } from "../../item-ops/contract";
import type { OrderLine } from "../contract";
import { OPS } from "../constants";

const FORBIDDEN = /^(phone|email|tel|mail|open_id|open_ids|电话|邮箱|手机|手机号)$/i;

export type PlanOrderResult =
  | { kind: "planned"; outcome: PlanOutcome; recordId?: string; assignedNo?: string | null }
  | { kind: "receipt"; status: "invalid" | "conflict" | "too_late" | "cancelled" | "misfiled"; message: string };

export interface OrderCtx {
  draft: Draft;
  locked: Snapshot;
  appliedIds: Record<string, string>;
  cancelled: Set<string>;
  already: Set<string>;
}

function hasForbidden(v: unknown, depth = 0): boolean {
  if (depth > 6 || v === null || v === undefined) return false;
  if (Array.isArray(v)) return v.some((x) => hasForbidden(x, depth + 1));
  if (typeof v !== "object") return false;
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (FORBIDDEN.test(k) || k.endsWith(".open_ids") || k.endsWith(".open_id")) return true;
    if (hasForbidden(val, depth + 1)) return true;
  }
  return false;
}

function asString(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return null;
}

function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => typeof x === "string" ? x : "").filter(Boolean);
  if (typeof v === "string") return v.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
  return [];
}

function tableOf(line: OrderLine): "pending" | "daily" | "routine" | "people" | "identity" | "unknown" {
  const t = (line.table ?? "").replace(/\.json$/, "");
  if (t === "people" || t === "people-local") return "people";
  if (t === "identity" || t === "identity.json") return "identity";
  if (t.includes("日常") || t === "daily") return "daily";
  if (t.includes("例行") || t === "routine") return "routine";
  if (t.includes("未完") || t.includes("临时追加工作记录") || t === "pending" || t === "temporary") return "pending";
  if (t === "") return "pending";
  return "unknown";
}

function findRec(draft: Draft, table: "pending" | "daily" | "routine", id: string): Record<string, unknown> | null {
  const doc = table === "pending" ? draft.pending() : table === "daily" ? draft.daily() : draft.routine();
  const rec = doc.records.find((r: { record_id?: string }) => r.record_id === id);
  return rec ?? null;
}

function fieldValue(rec: Record<string, unknown>, key: string): unknown {
  if (key in rec) return rec[key];
  return undefined;
}

function expectMismatch(rec: Record<string, unknown>, expect: Record<string, unknown>): string | null {
  for (const [k, want] of Object.entries(expect)) {
    const have = fieldValue(rec, k);
    if (JSON.stringify(have) !== JSON.stringify(want)) {
      return `${k} 期望 ${JSON.stringify(want)} 实际 ${JSON.stringify(have)}`;
    }
  }
  return null;
}

function statusOf(raw: string | null): Status | null {
  if (raw === null) return null;
  if (raw === "未开始" || raw === "进行中" || raw === "延期" || raw === "完成" || raw === "取消") return raw;
  return null;
}

function itemFromSet(set: Record<string, unknown>, fallback: Partial<ItemInput> = {}): ItemInput {
  const kindRaw = asString(set["任务属性"] ?? set["kind"]) ?? fallback.kind ?? "未完事项";
  const kind = kindRaw.includes("临时") ? "临时追加" as const : "未完事项" as const;
  const title = asString(set["标题"] ?? set["事项"]) ?? "";
  const short = asString(set["简称"]) ?? fallback.short ?? (title.includes("-") ? title.split("-")[0]! : title);
  const work = asString(set["具体工作"]) ?? fallback.work ?? (title.includes("-") ? title.slice(title.indexOf("-") + 1) : "");
  const caseId = asString(set["caseId"] ?? set["父事项"]) ?? fallback.caseId ?? null;
  return {
    kind,
    short,
    work,
    caseId,
    primary: asString(set["一级标签"] ?? set["一级目录"] ?? set["primary"]) ?? fallback.primary ?? "工作",
    secondary: asString(set["二级标签"] ?? set["二级目录"] ?? set["secondary"]) ?? fallback.secondary ?? "",
    owners: set["负责人"] !== undefined ? asList(set["负责人"]) : fallback.owners ?? [],
    helpers: set["协助人"] !== undefined ? asList(set["协助人"]) : fallback.helpers ?? [],
    due: asString(set["计划完成时间"] ?? set["due"]) ?? fallback.due ?? null,
    target: asString(set["事项目标完成时间"] ?? set["target"]) ?? fallback.target ?? null,
    rhythm: asString(set["跟进节奏"] ?? set["rhythm"]) ?? fallback.rhythm ?? null,
    status: statusOf(asString(set["状态"] ?? set["status"])) ?? fallback.status ?? "未开始",
    note: asString(set["备注"] ?? set["note"]) ?? fallback.note ?? "",
    urgent: set["紧急"] === true || set["urgent"] === true || asString(set["紧急"]) === "是",
  };
}

/** 只把指令里出现的字段放进 patch，避免 update 用空默认值覆盖协助人/负责人等。 */
function patchFromSet(set: Record<string, unknown>): Partial<ItemInput> {
  const p: Partial<ItemInput> = {};
  if (set["任务属性"] !== undefined || set["kind"] !== undefined) {
    const kindRaw = asString(set["任务属性"] ?? set["kind"]) ?? "未完事项";
    p.kind = kindRaw.includes("临时") ? "临时追加" : "未完事项";
  }
  if (set["简称"] !== undefined) p.short = asString(set["简称"]) ?? "";
  if (set["具体工作"] !== undefined) p.work = asString(set["具体工作"]) ?? "";
  if (set["标题"] !== undefined || set["事项"] !== undefined) {
    const title = asString(set["标题"] ?? set["事项"]) ?? "";
    if (set["简称"] === undefined) p.short = title.includes("-") ? title.split("-")[0]! : title;
    if (set["具体工作"] === undefined) p.work = title.includes("-") ? title.slice(title.indexOf("-") + 1) : "";
  }
  if (set["caseId"] !== undefined || set["父事项"] !== undefined) p.caseId = asString(set["caseId"] ?? set["父事项"]) ?? null;
  if (set["一级标签"] !== undefined || set["一级目录"] !== undefined || set["primary"] !== undefined) {
    p.primary = asString(set["一级标签"] ?? set["一级目录"] ?? set["primary"]) ?? "工作";
  }
  if (set["二级标签"] !== undefined || set["二级目录"] !== undefined || set["secondary"] !== undefined) {
    p.secondary = asString(set["二级标签"] ?? set["二级目录"] ?? set["secondary"]) ?? "";
  }
  if (set["负责人"] !== undefined) p.owners = asList(set["负责人"]);
  if (set["协助人"] !== undefined) p.helpers = asList(set["协助人"]);
  if (set["计划完成时间"] !== undefined || set["due"] !== undefined) p.due = asString(set["计划完成时间"] ?? set["due"]) ?? null;
  if (set["事项目标完成时间"] !== undefined || set["target"] !== undefined) p.target = asString(set["事项目标完成时间"] ?? set["target"]) ?? null;
  if (set["跟进节奏"] !== undefined || set["rhythm"] !== undefined) p.rhythm = asString(set["跟进节奏"] ?? set["rhythm"]) ?? null;
  if (set["状态"] !== undefined || set["status"] !== undefined) p.status = statusOf(asString(set["状态"] ?? set["status"])) ?? "未开始";
  if (set["备注"] !== undefined || set["note"] !== undefined) p.note = asString(set["备注"] ?? set["note"]) ?? "";
  if (set["紧急"] !== undefined || set["urgent"] !== undefined) p.urgent = set["紧急"] === true || set["urgent"] === true || asString(set["紧急"]) === "是";
  return p;
}

function resolveId(line: OrderLine, ctx: OrderCtx): string | null {
  if (line.record_id) return line.record_id;
  if (line.record_ref) return ctx.appliedIds[line.record_ref.order_id] ?? null;
  return null;
}

export function planOrder(line: OrderLine, ctx: OrderCtx): PlanOrderResult {
  if (line.op === "delete") return { kind: "receipt", status: "invalid", message: "delete 无效，删除请用 set_status" };
  if (!(OPS as readonly string[]).includes(line.op)) return { kind: "receipt", status: "invalid", message: `不支持的 op ${line.op}` };
  if (line.source !== line.dirSource) return { kind: "receipt", status: "misfiled", message: "来源与目录不符" };
  if (hasForbidden(line.set) || hasForbidden(line.expect)) {
    return { kind: "receipt", status: "invalid", message: "身份指令不得含电话、邮箱或 open_id" };
  }
  if (line.op === "cancel_order") {
    const target = asString(line.set?.["order_id"]) ?? line.record_id;
    if (!target) return { kind: "receipt", status: "invalid", message: "cancel_order 缺 order_id" };
    if (ctx.already.has(target) || ctx.appliedIds[target]) return { kind: "receipt", status: "too_late", message: "指令已落表，不能撤销" };
    ctx.cancelled.add(target);
    return { kind: "receipt", status: "cancelled", message: "已撤销未落表指令" };
  }
  if (line.op === "identity_upsert") {
    return planIdentity(line, ctx);
  }
  const table = tableOf(line);
  if (table === "unknown") return { kind: "receipt", status: "invalid", message: "未知表" };
  let op: Op | null = null;
  if (line.op.startsWith("people_") || table === "people") {
    op = peopleOp(line);
    if (op === null) return { kind: "receipt", status: "invalid", message: "人员指令无效" };
  } else if (line.op === "log") {
    const batch = ctx.draft.batch({
      type: "daily_log", before: {}, after: { ...(line.set ?? {}) },
      origin: "order", order_id: line.order_id, order_source: line.source,
    });
    return { kind: "planned", outcome: { ok: true, batch, extras: {} } };
  } else if (line.op === "create") {
    if (table === "pending") {
      op = { kind: "item.create", expectRevision: 0, input: itemFromSet(line.set ?? {}) };
    } else if (table === "daily") {
      const set = line.set ?? {};
      op = { kind: "daily.create", expectRevision: 0, input: { name: asString(set["小事项"] ?? set["标题"] ?? set["name"]) ?? "", caseId: asString(set["caseId"] ?? set["父事项"]) ?? "", owners: asList(set["负责人"]), helpers: asList(set["协助人"]), primary: asString(set["一级标签"]) ?? "工作", secondary: asString(set["二级标签"]) ?? "" } };
    } else if (table === "routine") {
      const set = line.set ?? {};
      op = { kind: "routine.create", expectRevision: 0, input: { name: asString(set["事项"] ?? set["标题"] ?? set["name"]) ?? "", primary: asString(set["一级标签"]) ?? "工作", secondary: asString(set["二级标签"]) ?? "" } };
    }
  } else {
    const id = resolveId(line, ctx);
    if (id === null) return { kind: "receipt", status: "invalid", message: "记录不存在" };
    if (table === "pending" || table === "daily" || table === "routine") {
      const rec = findRec(ctx.draft, table, id);
      if (rec === null) return { kind: "receipt", status: "invalid", message: "记录不存在" };
      if (line.expect) {
        const mismatch = expectMismatch(rec, line.expect);
        if (mismatch) return { kind: "receipt", status: "conflict", message: mismatch };
      }
    }
    op = mutateOp(line, table, id, ctx);
    if (op === null) return { kind: "receipt", status: "invalid", message: "无法映射到已有操作" };
  }
  if (op === null) return { kind: "receipt", status: "invalid", message: "无法映射到已有操作" };
  ctx.draft.origin = "order";
  ctx.draft.orderId = line.order_id;
  ctx.draft.orderSource = line.source;
  const outcome = planOnDraft(ctx.draft, op);
  if (!outcome.ok) {
    const code = outcome.error.code;
    if (code === "not_found") return { kind: "receipt", status: "invalid", message: "记录不存在" };
    return { kind: "receipt", status: "invalid", message: code };
  }
  const recordId = outcome.extras.created?.recordId ?? resolveId(line, ctx) ?? undefined;
  let assignedNo: string | null | undefined;
  if (recordId && (tableOf(line) === "pending") && outcome.ok) {
    const rec = findRec(ctx.draft, "pending", recordId);
    const no = rec && typeof rec["事项编号"] === "string" ? rec["事项编号"] : null;
    assignedNo = no;
  }
  return { kind: "planned", outcome, recordId, assignedNo };
}

function peopleOp(line: OrderLine): Op | null {
  const set = line.set ?? {};
  if (line.op === "people_add") {
    const name = asString(set["name"] ?? set["姓名"]);
    if (!name) return null;
    const aliases = asList(set["aliases"] ?? set["别名"]);
    return { kind: "people.create", expectRevision: 0, name, aliases };
  }
  const personId = asString(set["person_id"] ?? set["personId"] ?? line.record_id);
  if (!personId) return null;
  if (line.op === "people_rename") {
    const name = asString(set["name"] ?? set["姓名"] ?? set["to"]);
    if (!name) return null;
    const aliases = asList(set["aliases"] ?? set["别名"]);
    return { kind: "people.update", expectRevision: 0, personId, name, aliases };
  }
  if (line.op === "people_update") {
    return {
      kind: "people.update", expectRevision: 0, personId,
      name: asString(set["name"] ?? set["姓名"]) ?? undefined,
      aliases: set["aliases"] !== undefined || set["别名"] !== undefined ? asList(set["aliases"] ?? set["别名"]) : undefined,
      inactive: typeof set["inactive"] === "boolean" ? set["inactive"] : undefined,
    };
  }
  if (line.op === "people_disable") {
    return { kind: "people.update", expectRevision: 0, personId, inactive: true };
  }
  return null;
}

function mutateOp(line: OrderLine, table: "pending" | "daily" | "routine" | "people" | "identity", id: string, ctx: OrderCtx): Op | null {
  const set = line.set ?? {};
  if (line.op === "append_note") {
    const rec = table === "pending" || table === "daily" || table === "routine" ? findRec(ctx.draft, table, id) : null;
    if (rec === null) return null;
    const prev = typeof rec["本地备注"] === "string" ? rec["本地备注"] : typeof rec["备注"] === "string" ? rec["备注"] : "";
    const day = ctx.draft.ctx.clock.storageDay(ctx.draft.ctx.now);
    const iso = ctx.draft.ctx.clock.storageIso(ctx.draft.ctx.now);
    const hm = /(\d{2}:\d{2})/.exec(iso);
    const stamp = `${day} ${hm?.[1] ?? "00:00"}`;
    const add = asString(set["note"] ?? set["本地备注"] ?? set["备注"] ?? line.note) ?? "";
    const note = `${prev}${prev && !prev.endsWith("\n") ? "\n" : ""}${stamp} ${add}`.trim();
    if (table === "pending") return { kind: "item.update", expectRevision: 0, ref: { recordId: id }, patch: { note } };
    return null;
  }
  if (line.op === "set_status") {
    const st = asString(set["状态"] ?? set["status"] ?? set["完成状态"]);
    if (st === "已删除" || st === "已删除/归档" || st === "删除") {
      if (table === "pending") return { kind: "item.delete", expectRevision: 0, ref: { recordId: id } };
      if (table === "daily") return { kind: "daily.delete", expectRevision: 0, ref: { recordId: id } };
      if (table === "routine") return { kind: "routine.delete", expectRevision: 0, ref: { recordId: id } };
    }
    if (st === "归档") {
      if (table === "pending") return { kind: "item.archive", expectRevision: 0, ref: { recordId: id } };
    }
    if (st === "完成") {
      if (table === "pending") return { kind: "item.complete", expectRevision: 0, ref: { recordId: id } };
    }
    if (st === "取消" && table === "pending") return { kind: "item.setWhole", expectRevision: 0, ref: { recordId: id }, status: "取消" };
    if (table === "pending") {
      const status = statusOf(st);
      if (status === null) return null;
      return { kind: "item.update", expectRevision: 0, ref: { recordId: id }, patch: { status } };
    }
  }
  if (line.op === "update") {
    if (table === "pending") return { kind: "item.update", expectRevision: 0, ref: { recordId: id }, patch: patchFromSet(set) };
    if (table === "daily") return { kind: "daily.update", expectRevision: 0, ref: { recordId: id }, patch: { name: asString(set["小事项"] ?? set["标题"] ?? set["name"]) ?? undefined } };
    if (table === "routine") return { kind: "routine.update", expectRevision: 0, ref: { recordId: id }, patch: { name: asString(set["事项"] ?? set["标题"] ?? set["name"]) ?? undefined } };
  }
  return null;
}

function planIdentity(line: OrderLine, ctx: OrderCtx): PlanOrderResult {
  const set = line.set ?? {};
  if (hasForbidden(set)) return { kind: "receipt", status: "invalid", message: "身份指令不得含电话、邮箱或 open_id" };
  const personId = asString(set["person_id"] ?? line.record_id);
  if (!personId) return { kind: "receipt", status: "invalid", message: "缺 person_id" };
  const text = ctx.draft.raw("identityJson");
  let doc: { schema: "bigcase-identity/v1"; seq: number; people: Record<string, unknown>[] };
  if (text === null || text === "") doc = { schema: "bigcase-identity/v1", seq: 0, people: [] };
  else {
    try {
      const parsed = JSON.parse(text) as { seq?: number; people?: Record<string, unknown>[] };
      doc = { schema: "bigcase-identity/v1", seq: typeof parsed.seq === "number" ? parsed.seq : 0, people: Array.isArray(parsed.people) ? parsed.people : [] };
    } catch {
      return { kind: "receipt", status: "invalid", message: "identity.json 损坏" };
    }
  }
  const i = doc.people.findIndex((p) => p["person_id"] === personId);
  const next = { ...(i >= 0 ? doc.people[i] : {}), ...set, person_id: personId };
  if (i >= 0) doc.people[i] = next;
  else doc.people.push(next);
  const locked = ctx.locked;
  const existing = locked.files.identityJson?.text != null;
  const expectSeq = existing ? locked.seq.identityJson ?? null : null;
  doc.seq = (expectSeq ?? 0) + 1;
  const identityEntry = { key: "identityJson" as const, expectSeq, text: JSON.stringify(doc, null, 2) };
  const batch = ctx.draft.batch({
    type: "identity_upsert", recordId: personId, before: {}, after: { person_id: personId },
    origin: "order", order_id: line.order_id, order_source: line.source,
  });
  const entries = [...batch.entries.filter((e: { key: string }) => e.key !== "identityJson"), identityEntry];
  return { kind: "planned", outcome: { ok: true, batch: { ...batch, entries }, extras: {} } };
}
