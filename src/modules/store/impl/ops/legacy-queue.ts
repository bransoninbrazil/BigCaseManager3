import { FILES, readOptionalText, type DiskRecord, type Field, type FileKey } from "../../../repo/contract";
import { encodeJournalLine } from "../../../journal-lite/contract";
import { parseTable } from "../../../schema/contract";
import type { QueueItem } from "../../../orders/contract";
import { rebuild, repoOf, type StoreRuntime } from "../source";

const writableTables = ["pending", "daily", "routine"] as const;
type WritableTable = typeof writableTables[number];

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function accepts(field: Field, value: unknown) {
  switch (field.type) {
    case "text":
    case "datetime": return value === null || typeof value === "string";
    case "number": return value === null || typeof value === "number";
    case "checkbox": return typeof value === "boolean";
    case "select": return Array.isArray(value) && value.every((v) => typeof v === "string");
    case "link": return Array.isArray(value) && value.every((v) => object(v) && typeof v.id === "string" && v.id.trim() !== "");
    case "user": return Array.isArray(value) && value.length === 0;
    case "json": return true;
    default: return false;
  }
}

function emptyValue(field: Field) {
  if (["select", "link", "user"].includes(field.type)) return [];
  return field.type === "checkbox" ? false : null;
}

/** Replay only plugin-owned v1 create/update operations against the exact disk revision. */
function applyOps(key: WritableTable, records: DiskRecord[], fields: readonly Field[], ops: unknown[]) {
  const byId = new Map(records.map((r) => [r.record_id, r]));
  const byName = new Map(fields.map((f) => [f.name, f]));
  for (const op of ops) {
    if (!object(op) || (op.op !== "create" && op.op !== "update") || typeof op.record_id !== "string" || !op.record_id.trim() || !object(op.set)) return false;
    const set = op.set;
    // Old status/level spellings require a migration. Keep those entries pending.
    if (key === "pending" && ("状态" in set || "层级" in set)) {
      if ("状态" in set && !(Array.isArray(set.状态) && set.状态.length === 1 && ["未开始", "进行中", "延期", "完成", "取消"].includes(set.状态[0]))) return false;
      if ("层级" in set && !(Array.isArray(set.层级) && set.层级.length === 1 && ["事项", "大事项"].includes(set.层级[0]))) return false;
    }
    for (const [name, value] of Object.entries(set)) {
      const field = byName.get(name);
      if (!field || name === "record_id" || Object.hasOwn(Object.prototype, name) || !accepts(field, value)) return false;
    }
    let row = byId.get(op.record_id);
    if (op.op === "create") {
      if (row || op.expect !== undefined) return false;
      row = { ...Object.fromEntries(fields.map((f) => [f.name, emptyValue(f)])), record_id: op.record_id };
      records.push(row);
      byId.set(row.record_id, row);
    }
    if (!row) return false;
    if (op.expect !== undefined) {
      if (!object(op.expect)) return false;
      for (const [name, value] of Object.entries(op.expect)) {
        if (!byName.has(name) || JSON.stringify(row[name] ?? null) !== JSON.stringify(value ?? null)) return false;
      }
    }
    Object.assign(row, set);
    if (key === "pending" && "标题" in set && row.excel_abbr_only === true) row.excel_abbr_only = false;
  }
  return true;
}

export async function applyLegacyQueue(rt: StoreRuntime, item: QueueItem, donePath: string, changed: FileKey[]) {
  const unsupported = { ok: false as const, message: "这条待写入记录无法自动处理，已保留原件" };
  const conflict = { ok: false as const, message: "队列与当前数据不一致，已保留原件" };
  const key = writableTables.find((k) => FILES[k].relative === `tables/${item.table}.json`);
  if (item.origin !== "plugin" || !key) return unsupported;
  let q: unknown;
  try { q = JSON.parse(item.text); } catch { return unsupported; }
  if (!object(q) || q.schema !== "bigcase-queue/v1" || q.source !== "plugin" || q.table !== item.table ||
      typeof q.seq !== "number" || !Number.isSafeInteger(q.seq) || q.seq < 1 ||
      !item.file.endsWith(`/${q.seq}.json`) || !Array.isArray(q.ops) || q.ops.length === 0) return unsupported;
  const { seq, ops } = q;
  const done = await readOptionalText(rt.files, donePath);
  if (done.kind === "io") return { ok: false as const, message: "无法读取队列回执，已保留原件" };
  if (done.kind === "ok") {
    return done.text === item.text && (rt.snapshot?.seq[key] ?? 0) >= seq ? { ok: true as const } : conflict;
  }
  const res = await repoOf(rt).commit((snap) => {
    const parsed = parseTable(snap.files[key]?.text ?? "", FILES[key].relative);
    if (!parsed.ok) return { ok: false, code: "parse_failed" };
    const table = parsed.value;
    if (seq !== table.seq + 1) return { ok: false, code: "seq_conflict" };
    const records = [...table.records];
    if (!applyOps(key, records, table.fields, ops)) return { ok: false, code: "seq_conflict" };
    const now = rt.deps.clock.now();
    const actionId = `queue-${key}-${seq}`;
    const journal = encodeJournalLine({
      action_id: actionId, base_snapshot: { name: "tables", generated_at: rt.deps.clock.storageIso(now) },
      table: key === "daily" ? "daily_work" : key, type: "queue_apply", source: "plugin",
      before: { seq: table.seq }, after: { queue_file: `${item.table}/${seq}.json`, seq_before: table.seq, seq_after: seq, ops, source: "plugin" },
    }, now, (snap.seq.actions ?? 0) + 1, rt.deps.clock);
    return { ok: true, value: {
      actionId, entries: [{ key, expectSeq: table.seq, text: JSON.stringify({ ...table, records, seq }, null, 2) }],
      journal, queueDone: { table: key, seq, text: item.text },
    } };
  });
  if (!res.ok) return res.code === "seq_conflict" ? conflict : { ok: false as const, message: "队列写入失败，已保留原件" };
  rt.revision += 1;
  rebuild(rt, res.value);
  changed.push(key, "actions", "queue");
  return { ok: true as const };
}
