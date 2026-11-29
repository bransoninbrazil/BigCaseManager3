/** 大事项、回收站、目录 op：case.create / update / delete、trash.*、catalog.secondary.*（纯函数）。简称见 plan-abbr.ts。 */
import type { Op, Status } from "../../store/contract";
import type { Draft, PlanOutcome, Rec } from "./plan-shared";
import { allocateNumber } from "./number";
import { ARCHIVED_OLD_STATUS } from "../constants";
import {
  asCase, asItem, checkLabels, checkNewName, childrenOf, clone, diffColumns, fail, findIndex, legacyOldStatus,
  liveCase, nodeOf, numberingPool, trashEntry,
} from "./plan-shared";
import { defaultViewCaseIds, mergeCaseOrder, reorderIds } from "./order";
import { UNASSIGNED_SECONDARY_NAME } from "../../catalog-store/contract";

type OpOf<K extends Op["kind"]> = Extract<Op, { kind: K }>;
const CASE_STATUS: Status = "进行中";

function sameCase(doc: ReturnType<Draft["pending"]>, name: string, primary: string, secondary: string, except?: string): string | null {
  for (const r of doc.records) {
    const c = asCase(r);
    if (c !== null && !c.archived && c.caseId !== except && c.name.trim() === name && c.primary === primary && c.secondary === secondary) return c.caseId;
  }
  return null;
}

export function planCaseCreate(draft: Draft, op: OpOf<"case.create">): PlanOutcome {
  const { input } = op;
  const name = input.name.trim();
  if (name === "") fail("validation_failed", "name");
  if (input.secondary.trim() === "") fail("invalid_secondary", "secondary");
  checkLabels(draft, input.primary, input.secondary);
  const doc = draft.pending();
  const existing = sameCase(doc, name, input.primary, input.secondary);
  if (existing !== null) return { ok: true, batch: null, extras: { created: { caseId: existing } } };
  const code = nodeOf(draft, input.primary).code;
  const now = draft.ctx.clock.storageIso(draft.ctx.now);
  const caseId = draft.ctx.ids.createId();
  const rec = {
    record_id: caseId, 标题: name, ...(input.owners !== undefined ? { 负责人: [...input.owners] } : {}), 协助人: [],
    状态: [CASE_STATUS], 一级标签: [input.primary], 二级标签: [input.secondary],
    事项编号: code === "" ? "" : allocateNumber(numberingPool(draft), code, null), 层级: ["大事项"], 父事项: [],
    计划完成时间: null, 事项目标完成时间: null, 完成时间: null, 创建时间: now, 任务属性: ["未完事项"], 跟进节奏: null,
    备注: "", 旧状态: legacyOldStatus(CASE_STATUS, false), urgent: false, archived: false,
  } as Rec;
  doc.records.push(rec);
  draft.touch("pending");
  const { record_id: _id, ...after } = rec;
  return { ok: true, batch: draft.batch({ type: "create", recordId: caseId, before: {}, after }), extras: { created: { caseId } } };
}

export function planCaseUpdate(draft: Draft, op: OpOf<"case.update">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, kase } = liveCase(doc, op.ref.caseId);
  const p = op.patch;
  const name = (p.name ?? kase.name).trim();
  const primary = p.primary ?? kase.primary;
  const secondary = p.secondary ?? kase.secondary;
  if (name === "") fail("validation_failed", "name");
  const labelsChanged = primary !== kase.primary || secondary !== kase.secondary;
  if (labelsChanged) {
    if (secondary.trim() === "") fail("invalid_secondary", "secondary");
    checkLabels(draft, primary, secondary);
  }
  if ((name !== kase.name.trim() || labelsChanged) && sameCase(doc, name, primary, secondary, kase.caseId) !== null) fail("name_taken", "name");
  const next = clone(rec);
  if (p.name !== undefined) next["标题"] = name;
  if (labelsChanged) { next["一级标签"] = [primary]; next["二级标签"] = [secondary]; }
  if (p.owners !== undefined) next["负责人"] = [...p.owners]; // 不级联子事项
  const d = diffColumns(rec, next);
  const cascaded: string[] = [];
  if (labelsChanged) {
    for (const child of childrenOf(doc, kase.caseId)) {
      const i = findIndex(doc, child.record_id);
      doc.records[i] = { ...clone(child), 一级标签: [primary], 二级标签: [secondary] } as Rec;
      cascaded.push(child.record_id);
    }
  }
  if (Object.keys(d.after).length === 0) fail("unchanged");
  doc.records[index] = next;
  draft.touch("pending");
  const extra = cascaded.length > 0 ? { cascade_ids: cascaded } : undefined;
  return { ok: true, batch: draft.batch({ type: "update", recordId: kase.caseId, before: d.before, after: d.after, ...(extra ? { extra } : {}) }), extras: {} };
}

export function planCaseDelete(draft: Draft, op: OpOf<"case.delete">): PlanOutcome {
  const doc = draft.pending();
  const { index, rec, kase } = liveCase(doc, op.ref.caseId);
  if (op.requireNoOpen === true) {
    const open = childrenOf(doc, kase.caseId).filter((r) => {
      const item = asItem(r);
      return item !== null && item.archived === false && item.status !== "完成" && item.status !== "取消";
    });
    if (open.length > 0) fail("in_use", `c:${kase.caseId}`);
  }
  const children = childrenOf(doc, kase.caseId).filter((r) => asItem(r)?.archived === false);
  const records: Record<string, unknown> = { [kase.caseId]: clone(rec) };
  for (const c of children) records[c.record_id] = clone(c);
  for (const r of [rec, ...children]) {
    const i = findIndex(doc, r.record_id);
    doc.records[i] = { ...clone(r), archived: true, 旧状态: ARCHIVED_OLD_STATUS } as Rec;
  }
  draft.touch("pending");
  const itemIds = children.map((c) => c.record_id);
  const entry = trashEntry(draft, { kind: "case", type: "大事项", originalIndex: index, caseId: kase.caseId, itemIds, records });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  const trashId = entry["trashId"] as string;
  const batch = draft.batch({ type: "delete", recordId: kase.caseId, before: { archived: false }, after: { archived: true, 旧状态: ARCHIVED_OLD_STATUS }, extra: { trash_id: trashId, item_ids: itemIds } });
  return { ok: true, batch, extras: { trashId } };
}

/** 还原一条：archived=false；旧状态是「已删除/归档」或空时按状态回填，否则保留删除前原文。 */
function revive(saved: Rec): Rec {
  const r = { ...clone(saved), archived: false } as Rec;
  const old = typeof r["旧状态"] === "string" ? r["旧状态"].trim() : "";
  if (old === "" || old === ARCHIVED_OLD_STATUS) {
    const parsed = asItem(r) ?? asCase(r);
    r["旧状态"] = legacyOldStatus(parsed?.status ?? "未开始", parsed !== null && "urgent" in parsed ? parsed.urgent : false);
  }
  return r;
}

function put(doc: ReturnType<Draft["pending"]>, rec: Rec, originalIndex: unknown): void {
  const i = findIndex(doc, rec.record_id);
  if (i >= 0) { doc.records[i] = rec; return; }
  const at = typeof originalIndex === "number" && originalIndex >= 0 && originalIndex <= doc.records.length ? originalIndex : doc.records.length;
  doc.records.splice(at, 0, rec);
}

export function planTrashRestore(draft: Draft, op: OpOf<"trash.restore">): PlanOutcome {
  const trash = draft.trash();
  const at = trash.entries.findIndex((e) => e["trashId"] === op.trashId);
  const entry = trash.entries[at];
  if (entry === undefined) fail("not_found", "trashId");
  const saved = (typeof entry["records"] === "object" && entry["records"] !== null ? entry["records"] : {}) as Record<string, Rec>;
  if (Object.keys(saved).length === 0) fail("not_found", "records");
  const doc = draft.pending();
  const items: string[] = [];
  const cases: string[] = [];
  for (const [id, raw] of Object.entries(saved)) {
    const rec = revive({ ...raw, record_id: raw.record_id ?? id });
    put(doc, rec, entry["kind"] === "item" || id === entry["caseId"] ? entry["originalIndex"] : undefined);
    (asCase(rec) !== null ? cases : items).push(rec.record_id);
  }
  // 原大事项不在表里或已归档：一起恢复（表里有就就地还原；不在表里时从其它 trash entry 的 records 取）
  const caseId = typeof entry["caseId"] === "string" ? entry["caseId"] : null;
  if (caseId !== null && !cases.includes(caseId)) {
    const i = findIndex(doc, caseId);
    const current = doc.records[i];
    const kase = asCase(current);
    if (current !== undefined && kase !== null && kase.archived) { doc.records[i] = revive(current); cases.push(caseId); }
    if (current === undefined) {
      const other = trash.entries.find((e) => e !== entry && typeof e["records"] === "object" && e["records"] !== null && caseId in (e["records"] as object));
      const rec = other ? (other["records"] as Record<string, Rec>)[caseId] : undefined;
      if (rec !== undefined) { put(doc, revive(rec), undefined); cases.push(caseId); }
    }
  }
  trash.entries.splice(at, 1);
  draft.touch("pending");
  draft.touch("trash");
  const batch = draft.batch({ type: "restore", recordId: cases[0] ?? items[0], before: { archived: true }, after: { archived: false }, extra: { trash_id: op.trashId, item_ids: items, case_ids: cases } });
  return { ok: true, batch, extras: { restored: { items, cases } } };
}

export function purgedArchiveOf(draft: Draft, entries: readonly Record<string, unknown>[]): { day: string; file: string; rows: Record<string, unknown>[] } {
  const day = draft.ctx.clock.storageDay(draft.ctx.now).replace(/-/g, "");
  const file = draft.ctx.purgedFile;
  if (!file) fail("io_failed");
  const purgedAt = draft.ctx.clock.storageIso(draft.ctx.now);
  const rows = entries.map((entry) => ({ purgedAt, trashId: entry["trashId"], entry }));
  return { day, file, rows };
}

export function planTrashPurge(draft: Draft, op: OpOf<"trash.purge">): PlanOutcome {
  const trash = draft.trash();
  const at = trash.entries.findIndex((e) => e["trashId"] === op.trashId);
  const entry = trash.entries[at];
  if (entry === undefined) fail("not_found", "trashId");
  trash.entries.splice(at, 1);
  draft.touch("trash");
  const archive = purgedArchiveOf(draft, [entry]);
  const batch = draft.batch({ type: "delete", before: { trashId: op.trashId }, after: {}, extra: { action: "purge", trash_ids: [op.trashId], file: archive.file } });
  return { ok: true, batch: { ...batch, appends: [{ target: "purged", day: archive.day, rows: archive.rows }] }, extras: { purged: { trashIds: [op.trashId], file: archive.file } } };
}

export function planTrashPurgeAll(draft: Draft, _op: OpOf<"trash.purgeAll">): PlanOutcome {
  const trash = draft.trash();
  const entries = trash.entries.slice();
  if (entries.length === 0) return fail("unchanged");
  const archive = purgedArchiveOf(draft, entries);
  const trashIds = entries.map((entry) => String(entry["trashId"]));
  trash.entries = [];
  draft.touch("trash");
  const batch = draft.batch({ type: "delete", before: { trashIds }, after: {}, extra: { action: "purge", trash_ids: trashIds, file: archive.file } });
  return { ok: true, batch: { ...batch, appends: [{ target: "purged", day: archive.day, rows: archive.rows }] }, extras: { purged: { trashIds, file: archive.file } } };
}

export function planSecondaryCreate(draft: Draft, op: OpOf<"catalog.secondary.create">): PlanOutcome {
  nodeOf(draft, op.primary);
  const name = checkNewName(op.name);
  if (name === UNASSIGNED_SECONDARY_NAME) fail("validation_failed", "name");
  const doc = draft.json("categories", () => ({ schema: "bigcase-categories/v1", seq: 0, primaries: {} }));
  const primaries = (typeof doc["primaries"] === "object" && doc["primaries"] !== null ? doc["primaries"] : {}) as Record<string, unknown>;
  const list = Array.isArray(primaries[op.primary]) ? [...(primaries[op.primary] as unknown[])] : [];
  if (list.includes(name)) fail("name_taken", "name");
  list.push(name);
  doc["primaries"] = { ...primaries, [op.primary]: list };
  if ("updated_at" in doc) doc["updated_at"] = draft.ctx.clock.storageIso(draft.ctx.now);
  draft.touch("categories");
  return { ok: true, batch: draft.batch({ type: "catalog", before: {}, after: { kind: "secondary", primary: op.primary, name } }), extras: {} };
}

export function planSecondaryRename(draft: Draft, op: OpOf<"catalog.secondary.rename">): PlanOutcome {
  const node = nodeOf(draft, op.primary);
  const to = checkNewName(op.to);
  if (to === UNASSIGNED_SECONDARY_NAME) fail("validation_failed", "to");
  const from = op.from.trim();
  if (from === to) fail("unchanged", "to");
  if (!node.secondaries.includes(from)) fail("not_found", "from");
  if (node.secondaries.includes(to)) fail("name_taken", "to");

  const categories = draft.json("categories", () => ({}));
  const primaries = categories.primaries as Record<string, unknown>;
  const list = primaries[op.primary] as string[];
  primaries[op.primary] = list.map((name) => (name === from ? to : name));
  draft.touch("categories");

  const doc = draft.pending();
  const affected: string[] = [];
  for (let index = 0; index < doc.records.length; index += 1) {
    const rec = doc.records[index];
    if (rec === undefined) continue;
    const item = asItem(rec);
    if (item !== null) {
      if (item.archived) continue;
      if (item.primary !== op.primary || item.secondary !== from) continue;
      if (item.caseId === null) {
        if (item.status === "完成" || item.status === "取消") continue;
      }
      const next = clone(rec);
      next["二级标签"] = [to];
      doc.records[index] = next;
      affected.push(item.recordId);
      continue;
    }
    const kase = asCase(rec);
    if (kase === null) continue;
    if (kase.archived) continue;
    if (kase.primary !== op.primary || kase.secondary !== from) continue;
    const nextCase = clone(rec);
    nextCase["二级标签"] = [to];
    doc.records[index] = nextCase;
    affected.push(kase.caseId);
    for (const child of childrenOf(doc, kase.caseId)) {
      const childItem = asItem(child);
      if (childItem === null || childItem.archived) continue;
      const childIndex = findIndex(doc, childItem.recordId);
      if (childIndex < 0) continue;
      const childNext = clone(child);
      childNext["二级标签"] = [to];
      doc.records[childIndex] = childNext;
      affected.push(childItem.recordId);
    }
  }
  draft.touch("pending");

  return {
    ok: true,
    batch: draft.batch({ type: "catalog", before: {}, after: { kind: "secondary.rename", primary: op.primary, from, to } }),
    extras: { affected },
  };
}

export function planSecondaryDelete(draft: Draft, op: OpOf<"catalog.secondary.delete">): PlanOutcome {
  const node = nodeOf(draft, op.primary);
  if (!node.secondaries.includes(op.name)) fail("not_found", "name");
  const doc = draft.pending();
  const cases = new Map<string, { primary: string; secondary: string }>();
  for (const rec of doc.records) {
    const c = asCase(rec);
    if (c === null || c.archived) continue;
    cases.set(c.caseId, { primary: c.primary, secondary: c.secondary });
  }
  let open = 0;
  for (const rec of doc.records) {
    const item = asItem(rec);
    if (item === null || item.archived) continue;
    if (item.status === "完成" || item.status === "取消") continue;
    let primary = item.primary;
    let secondary = item.secondary;
    if (item.caseId) {
      const parent = cases.get(item.caseId);
      if (parent) {
        primary = parent.primary;
        secondary = parent.secondary;
      }
    }
    if (primary === op.primary && secondary === op.name) open += 1;
  }
  if (open > 0) fail("in_use", `s:${op.primary}/${op.name}`);
  const json = draft.json("categories", () => ({}));
  const primaries = json["primaries"];
  if (primaries && typeof primaries === "object" && !Array.isArray(primaries)) {
    const list = (primaries as Record<string, unknown>)[op.primary];
    if (Array.isArray(list)) {
      (primaries as Record<string, unknown>)[op.primary] = list.filter((n) => n !== op.name);
    }
  }
  draft.touch("categories");
  return {
    ok: true,
    batch: draft.batch({ type: "catalog", before: {}, after: { kind: "secondary.delete", primary: op.primary, name: op.name } }),
    extras: {},
  };
}

export function planCaseReorder(draft: Draft, op: OpOf<"case.reorder">): PlanOutcome {
  const doc = draft.pending();
  liveCase(doc, op.caseId);
  if (op.beforeCaseId !== null) {
    const before = doc.records.find((rec) => {
      const kase = asCase(rec);
      return kase !== null && !kase.archived && kase.caseId === op.beforeCaseId;
    });
    if (before === undefined) fail("not_found", "beforeCaseId");
  }
  const defaultIds = defaultViewCaseIds(draft.locked);
  const restIds: string[] = [];
  for (const rec of doc.records) {
    const kase = asCase(rec);
    if (kase !== null && !kase.archived) restIds.push(kase.caseId);
  }
  const fallbackIds = mergeCaseOrder(null, defaultIds, restIds);
  const fileText = draft.raw("caseOrder");
  let current: readonly string[];
  if (fileText !== null) current = draft.caseOrder().ids;
  else if (op.seed !== undefined) current = op.seed;
  else current = defaultIds;
  const next = reorderIds(current, fallbackIds, op.caseId, op.beforeCaseId);
  if (next.length === current.length && next.every((id, i) => id === current[i])) fail("unchanged");
  const order = draft.caseOrder();
  order.ids = next;
  draft.touch("caseOrder");
  return { ok: true, batch: draft.batch({ type: "update", before: {}, after: {}, extra: { action: "reorder" } }), extras: {} };
}
