import type { Op } from "../../store/contract";
import type { Draft, PlanOutcome, Rec, TableDoc } from "./plan-shared";
import { clone, fail, findIndex } from "./plan-shared";

/** 条目是否为例行/日常页回收站种类。分派用。 */
export function isPageTrashKind(kind: unknown): boolean {
  return kind === "routine" || kind === "routine-act" || kind === "daily" || kind === "daily-group";
}

function asRecords(entry: Record<string, unknown>): Record<string, Rec> {
  const raw = entry["records"];
  if (typeof raw !== "object" || raw === null) return {};
  return raw as Record<string, Rec>;
}

function putRecord(doc: TableDoc, rec: Rec, originalIndex: unknown): void {
  const copy = clone(rec);
  const i = findIndex(doc, copy.record_id);
  if (i >= 0) {
    doc.records[i] = copy;
    return;
  }
  const at = typeof originalIndex === "number" && originalIndex >= 0 && originalIndex <= doc.records.length
    ? originalIndex
    : doc.records.length;
  doc.records.splice(at, 0, copy);
}

function mergeActs(existing: Rec, incoming: Rec): Rec {
  const out = clone(existing);
  const current = Array.isArray(out["例行规则"]) ? [...(out["例行规则"] as unknown[])] : [];
  const ids = new Set(
    current.map((a) => (typeof a === "object" && a !== null && typeof (a as { id?: unknown }).id === "string" ? (a as { id: string }).id : "")),
  );
  const added = Array.isArray(incoming["例行规则"]) ? (incoming["例行规则"] as unknown[]) : [];
  for (const act of added) {
    const id = typeof act === "object" && act !== null && typeof (act as { id?: unknown }).id === "string" ? (act as { id: string }).id : "";
    if (id !== "" && ids.has(id)) continue;
    current.push(act);
    if (id !== "") ids.add(id);
  }
  out["例行规则"] = current;
  return out;
}

function restoreRoutine(draft: Draft, entry: Record<string, unknown>, kind: string): string[] {
  const doc = draft.routine();
  const saved = asRecords(entry);
  const ids: string[] = [];
  for (const [id, raw] of Object.entries(saved)) {
    const rec = { ...clone(raw), record_id: raw.record_id ?? id };
    const at = findIndex(doc, rec.record_id);
    if (kind === "routine-act" && at >= 0) {
      doc.records[at] = mergeActs(doc.records[at]!, rec);
    } else {
      putRecord(doc, rec, entry["originalIndex"]);
    }
    ids.push(rec.record_id);
  }
  if (ids.length === 0) fail("not_found", "records");
  draft.touch("routine");
  return ids;
}

function restoreDaily(draft: Draft, entry: Record<string, unknown>): string[] {
  const doc = draft.daily();
  const saved = asRecords(entry);
  const ids: string[] = [];
  for (const [id, raw] of Object.entries(saved)) {
    const rec = { ...clone(raw), record_id: raw.record_id ?? id };
    putRecord(doc, rec, entry["originalIndex"]);
    ids.push(rec.record_id);
  }
  if (ids.length === 0) fail("not_found", "records");
  draft.touch("daily");
  return ids;
}

/** 恢复 routine / routine-act / daily / daily-group。只删动作且组已不在时连组一起恢复。 */
export function planTrashRestorePage(draft: Draft, op: Extract<Op, { kind: "trash.restore" }>): PlanOutcome {
  const trash = draft.trash();
  const at = trash.entries.findIndex((e) => e["trashId"] === op.trashId);
  const entry = trash.entries[at];
  if (entry === undefined) fail("not_found", "trashId");
  const kind = entry["kind"];
  if (!isPageTrashKind(kind)) fail("not_found", "trashId");
  const restoredIds = kind === "routine" || kind === "routine-act"
    ? restoreRoutine(draft, entry, String(kind))
    : restoreDaily(draft, entry);
  trash.entries.splice(at, 1);
  draft.touch("trash");
  return {
    ok: true,
    batch: draft.batch({
      type: "restore",
      recordId: restoredIds[0],
      before: { trashId: op.trashId },
      after: {},
      extra: { trash_id: op.trashId, item_ids: restoredIds },
    }),
    extras: { restored: { items: restoredIds, cases: [] } },
  };
}
