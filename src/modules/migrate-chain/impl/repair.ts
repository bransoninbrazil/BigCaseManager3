/** 修复=选项与回收站对账；升级=未完成的 3.2.0/D7 记账。已完成不重跑。损坏/更高版本不写。 */
import type { Batch, Snapshot } from "../../repo/contract";
import { encodeJournalLine } from "../../journal-lite/contract";
import type { TimezonePort } from "../../timezone/contract";
import { inspectSnapshot } from "./inspect";
import { migrationOf } from "./inspect";

export interface RepairIds { createId: () => string }

function statusEntry(snap: Snapshot, text: string): { key: "tablesMerge"; expectSeq: number | null; text: string } {
  const existing = snap.files.tablesMerge?.text != null;
  const expectSeq = existing ? (typeof (JSON.parse(snap.files.tablesMerge!.text!) as { seq?: number }).seq === "number"
    ? (JSON.parse(snap.files.tablesMerge!.text!) as { seq: number }).seq : null) : null;
  let doc: Record<string, unknown>;
  try { doc = { ...JSON.parse(text) as Record<string, unknown> }; } catch { doc = { schema: "bigcase-tables-merge/v2" }; }
  const seq = (expectSeq ?? 0) + 1;
  doc["seq"] = seq;
  return { key: "tablesMerge", expectSeq, text: JSON.stringify(doc, null, 2) };
}

function journal(type: string, clock: TimezonePort, ids: RepairIds, now: Date, after: Record<string, unknown>, seq: number): Batch["journal"] & { actionId: string } {
  const actionId = `act-${ids.createId()}`;
  const encoded = encodeJournalLine({
    action_id: actionId,
    base_snapshot: { name: "tables", generated_at: clock.storageIso(now) },
    table: "pending",
    type, before: {}, after, source: "plugin", origin: "ui",
  }, now, seq, clock);
  return { actionId, day: encoded.day, line: encoded.line };
}

export function planRepair(snap: Snapshot, clock: TimezonePort, ids: RepairIds): { ok: true; batch: Batch | null } | { ok: false; message: string } {
  const report = inspectSnapshot(snap, true);
  if (report.migration === "damaged" || report.migration === "newer") return { ok: false, message: "损坏或更高版本，只读，不写文件" };
  if (!report.canRepair && report.repairCount === 0) return { ok: true, batch: null };
  const now = clock.now();
  const j = journal("data_repair", clock, ids, now, { repairCount: report.repairCount }, (snap.seq.actions ?? 0) + 1);
  let trashText: string | null = null;
  const trash = snap.files.trash?.text;
  if (trash) {
    try {
      const doc = JSON.parse(trash) as { seq: number; entries: { itemIds?: string[] }[]; [k: string]: unknown };
      const live = new Set<string>();
      const pending = snap.files.pending?.text;
      if (pending) {
        const recs = (JSON.parse(pending) as { records?: { record_id?: string }[] }).records ?? [];
        for (const r of recs) if (r.record_id) live.add(r.record_id);
      }
      const before = doc.entries.length;
      doc.entries = doc.entries.filter((e) => !(e.itemIds ?? []).some((id) => live.has(id)));
      if (doc.entries.length !== before) {
        const expectSeq = snap.seq.trash ?? null;
        doc.seq = (expectSeq ?? 0) + 1;
        trashText = JSON.stringify(doc, null, 2);
      }
    } catch { return { ok: false, message: "回收站无法修复" }; }
  }
  const entries: { key: "trash"; expectSeq: number | null; text: string }[] = [];
  if (trashText !== null) entries.push({ key: "trash", expectSeq: snap.seq.trash ?? null, text: trashText });
  if (entries.length === 0) return { ok: true, batch: null };
  return { ok: true, batch: { actionId: j.actionId, entries, journal: { day: j.day, line: j.line } } };
}

export function planUpgrade(snap: Snapshot, clock: TimezonePort, ids: RepairIds): { ok: true; batch: Batch | null } | { ok: false; message: string } {
  const mig = migrationOf(snap.files.tablesMerge?.text ?? null);
  if (mig.status === "complete") return { ok: true, batch: null };
  if (mig.status === "damaged" || mig.status === "newer") return { ok: false, message: "损坏或更高版本，只读，不写文件" };
  const now = clock.now();
  const prev = snap.files.tablesMerge?.text ?? JSON.stringify({ schema: "bigcase-tables-merge/v2", merged: false, schema_320: false });
  let doc: Record<string, unknown>;
  try { doc = JSON.parse(prev) as Record<string, unknown>; } catch { return { ok: false, message: "tables-merge.json 损坏" }; }
  doc["schema"] = "bigcase-tables-merge/v2";
  doc["merged"] = true;
  doc["schema_320"] = true;
  const entry = statusEntry(snap, JSON.stringify(doc));
  const j = journal("schema_migrate", clock, ids, now, { merged: true, schema_320: true }, (snap.seq.actions ?? 0) + 1);
  return { ok: true, batch: { actionId: j.actionId, entries: [entry], journal: { day: j.day, line: j.line } } };
}
