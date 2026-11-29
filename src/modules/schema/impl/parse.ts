import type { Case, Item, ParseResult, Status, TrashEntry } from "../contract";
import type { TableFile } from "../../repo/contract";

const STATUS_MAP: Readonly<Record<string, Status>> = {
  未启动: "未开始",
  正常开展中: "进行中",
  紧急进行中: "进行中",
  延期未开始: "延期",
  完结: "完成",
  停止: "取消",
  未开始: "未开始",
  进行中: "进行中",
  延期: "延期",
  完成: "完成",
  取消: "取消",
  "已删除/归档": "取消",
};

function fail<T>(path: string): ParseResult<T> {
  return { ok: false, code: "parse_failed", path };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function firstString(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) {
    for (const x of v) {
      if (typeof x === "string" && x.trim() !== "") return x;
    }
  }
  return null;
}

function stringList(v: unknown): string[] {
  if (typeof v === "string") return v.trim() === "" ? [] : [v];
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x === "string" && x.trim() !== "") out.push(x);
  }
  return out;
}

function timeField(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

/** 审合时改（A）：与 5.0.4 data-types.ts mapStatus 对齐——先 trim；「紧急进行中」另给 urgent。 */
function mapStatus(raw: unknown): Status {
  const s = (firstString(raw) ?? "").trim();
  return STATUS_MAP[s] ?? "未开始";
}

function parentCaseId(v: unknown): string | null {
  if (typeof v === "string") return v.trim() === "" ? null : v;
  if (!Array.isArray(v)) return null;
  const first = v[0];
  if (isRecord(first) && typeof first.id === "string" && first.id.trim() !== "") return first.id;
  return null;
}

export function parseTable(text: string, path: string): ParseResult<TableFile> {
  const data = parseJson(text);
  if (!isRecord(data)) return fail(path);
  const seq = data.seq;
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) return fail(path);
  const fields = data.fields;
  if (!Array.isArray(fields)) return fail(path);
  for (const f of fields) {
    if (!isRecord(f) || typeof f.name !== "string") return fail(path);
  }
  const records = data.records;
  if (!Array.isArray(records)) return fail(path);
  for (const r of records) {
    if (!isRecord(r) || typeof r.record_id !== "string" || r.record_id.trim() === "") return fail(path);
  }
  return { ok: true, value: data as unknown as TableFile };
}

export function parseTrash(
  text: string,
): ParseResult<{ schema: "bigcase-trash/v1"; seq: number; entries: readonly TrashEntry[] }> {
  const path = "trash.json";
  const data = parseJson(text);
  if (!isRecord(data)) return fail(path);
  if (data.schema !== "bigcase-trash/v1") return fail(path);
  if (typeof data.seq !== "number") return fail(path);
  if (!Array.isArray(data.entries)) return fail(path);
  return {
    ok: true,
    value: {
      schema: "bigcase-trash/v1",
      seq: data.seq,
      entries: data.entries as readonly TrashEntry[],
    },
  };
}

/** 菜单归档：archived:true。删除：旧状态/状态「已删除/归档」。兼容 5.0.4 isArchived500 的「已删除」「归档」。 */
function isArchivedFlag(flag: unknown, oldStatus: string | null | undefined, rawStatus: string): boolean {
  if (flag === true) return true;
  const from = (oldStatus ?? "").trim();
  const status = rawStatus.trim();
  const marks = new Set(["已删除/归档", "已删除", "归档"]);
  return marks.has(from) || marks.has(status);
}

export function parseItem(raw: Readonly<Record<string, unknown>>): ParseResult<Item | Case> {
  const path = "item";
  const recordId = raw.record_id;
  if (typeof recordId !== "string" || recordId.trim() === "") return fail(path);
  const level = firstString(raw.层级);
  const name = firstString(raw.标题) ?? "";
  const primary = firstString(raw.一级标签) ?? firstString(raw.一级) ?? "";
  const secondary = firstString(raw.二级标签) ?? firstString(raw.二级) ?? "";
  const number = firstString(raw.事项编号) ?? "";
  const rawStatus = (firstString(raw.状态) ?? "").trim();
  const status = mapStatus(raw.状态);
  const archived = isArchivedFlag(raw.archived, firstString(raw.旧状态), rawStatus);
  if (level === "大事项" || level === "大目标") {
    const c: Case = { caseId: recordId, name, primary, secondary, number, status, archived, owners: stringList(raw.负责人), due: timeField(raw.计划完成时间) }; // 审合时改（A）：大事项负责人
    return { ok: true, value: c };
  }
  const attrs = stringList(raw.任务属性);
  const kind: Item["kind"] = attrs.includes("临时追加事项") ? "临时追加" : "未完事项";
  const item: Item = {
    recordId,
    kind,
    name,
    primary,
    secondary,
    caseId: parentCaseId(raw.父事项),
    status,
    owners: stringList(raw.负责人),
    helpers: stringList(raw.协助人),
    due: timeField(raw.计划完成时间),
    target: timeField(raw.事项目标完成时间),
    rhythm: firstString(raw.跟进节奏) || null,
    rhythmHint: firstString(raw.跟进频率) || null,
    createdAt: timeField(raw.创建时间),
    doneAt: timeField(raw.完成时间),
    number,
    note: firstString(raw.备注) ?? "",
    urgent: raw.urgent === true || rawStatus === "紧急进行中", // 审合时改（A）：5.0.4 紧急进行中 → urgent
    archived,
  };
  return { ok: true, value: item };
}
