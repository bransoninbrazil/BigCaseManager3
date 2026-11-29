import type { CheckIssue, CheckReport } from "../../store/contract";
import type { Snapshot } from "../../repo/contract";
import { FILES } from "../../repo/contract";
import { parseItem, parseTable } from "../../schema/contract";
import { createPeople, isNonPersonName } from "../../people/contract";
import type { MigrationStatus } from "../contract";

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null;
}

export function migrationOf(text: string | null): { status: MigrationStatus; issues: CheckIssue[] } {
  if (text === null || text === "") return { status: "pending", issues: [{ code: "migrate_pending", message: "尚未完成 3.2.0 / D7 迁移" }] };
  try {
    const rec = asRecord(JSON.parse(text));
    if (rec === null) return { status: "damaged", issues: [{ code: "migrate_damaged", message: "tables-merge.json 损坏", path: "tables-merge.json" }] };
    const schema = rec["schema"];
    if (typeof schema === "string") {
      const m = /\/v(\d+)$/.exec(schema);
      const ver = m ? Number(m[1]) : null;
      if (ver !== null && ver > 2) return { status: "newer", issues: [{ code: "migrate_newer", message: "数据版本更高，本版只读", path: "tables-merge.json" }] };
    }
    if (schema !== "bigcase-tables-merge/v2") {
      return { status: "damaged", issues: [{ code: "migrate_damaged", message: "无法识别的 tables-merge schema", path: "tables-merge.json" }] };
    }
    if (rec["merged"] === true && rec["schema_320"] === true) return { status: "complete", issues: [] };
    return { status: "pending", issues: [{ code: "migrate_pending", message: "尚未完成 3.2.0 / D7 迁移" }] };
  } catch {
    return { status: "damaged", issues: [{ code: "migrate_damaged", message: "tables-merge.json 损坏", path: "tables-merge.json" }] };
  }
}

function unrecognized(snap: Snapshot): { name: string; count: number }[] {
  const api = createPeople(snap.files.people?.text ?? null, snap.files.botsSeed?.text ?? null, snap.files.peopleLocal?.text ?? null, snap.files.identity?.text ?? null);
  const recognized = new Set<string>();
  for (const p of api.read()) {
    recognized.add(p.name);
    if (p.displayName) recognized.add(p.displayName);
    for (const a of p.aliases) recognized.add(a);
  }
  const text = snap.files.pending?.text ?? null;
  if (text === null) return [];
  const table = parseTable(text, FILES.pending.relative);
  if (!table.ok) return [];
  const counts = new Map<string, number>();
  for (const rec of table.value.records) {
    const parsed = parseItem(rec);
    if (!parsed.ok || !("recordId" in parsed.value) || parsed.value.archived) continue;
    for (const n of [...parsed.value.owners, ...parsed.value.helpers]) {
      const t = n.trim();
      if (t !== "" && !recognized.has(t) && !isNonPersonName(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, "zh"));
}


function textOf(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v) && typeof v[0] === "string") return v[0].trim();
  return "";
}
function isArchivedRow(r: Record<string, unknown>): boolean {
  if (r["archived"] === true) return true;
  const marks = new Set(["已删除/归档", "已删除", "归档"]);
  return marks.has(textOf(r["旧状态"])) || marks.has(textOf(r["状态"]));
}

function trashIssues(snap: Snapshot): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const text = snap.files.trash?.text;
  if (!text) return issues;
  let entries: unknown[] = [];
  try {
    const rec = asRecord(JSON.parse(text));
    entries = rec && Array.isArray(rec["entries"]) ? rec["entries"] : [];
  } catch {
    return [{ code: "trash_damaged", message: "回收站无法解析", path: "trash.json" }];
  }
  const live = new Set<string>();
  const pendingText = snap.files.pending?.text;
  if (pendingText) {
    try {
      const rec = asRecord(JSON.parse(pendingText));
      const records = rec && Array.isArray(rec["records"]) ? rec["records"] as Record<string, unknown>[] : [];
      for (const r of records) {
        if (typeof r.record_id !== "string") continue;
        if (isArchivedRow(r)) continue;
        live.add(r.record_id);
      }
    } catch { /* 主表解析失败另有通道 */ }
  }
  for (const e of entries) {
    const row = asRecord(e);
    if (!row) continue;
    const ids = Array.isArray(row["itemIds"]) ? row["itemIds"] : [];
    for (const id of ids) {
      if (typeof id === "string" && live.has(id)) {
        issues.push({ code: "trash_vs_table", message: `回收站与主表同时有 ${id}`, path: "trash.json" });
      }
    }
  }
  return issues;
}

export function inspectSnapshot(snap: Snapshot, canWrite: boolean): CheckReport {
  const mig = migrationOf(snap.files.tablesMerge?.text ?? null);
  const issues = [...mig.issues, ...trashIssues(snap)];
  const names = unrecognized(snap);
  const repairCount = issues.filter((i) => i.code === "trash_vs_table" || i.code === "options_fix").length;
  const blocked = mig.status === "damaged" || mig.status === "newer";
  return {
    issues,
    migration: mig.status,
    unrecognized: names,
    repairCount,
    canRepair: canWrite && !blocked && repairCount > 0,
    canUpgrade: canWrite && mig.status === "pending",
  };
}
