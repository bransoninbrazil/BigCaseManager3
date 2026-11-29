import type { Daily, ParseResult } from "../contract";

const STATUSES: readonly string[] = [
  "未启动",
  "紧急进行中",
  "正常开展中",
  "延期",
  "已完成",
  "取消",
];

function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function firstText(value: unknown): string {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = text(entry);
      if (found !== null) return found;
    }
    return "";
  }
  return text(value) ?? "";
}

function textList(value: unknown): readonly string[] {
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const entry of value) {
      const found = text(entry);
      if (found !== null) out.push(found);
    }
    return out;
  }
  const single = text(value);
  return single === null ? [] : [single];
}

function statusOf(raw: unknown): Daily["status"] {
  const candidates = Array.isArray(raw) ? raw : [raw];
  for (const candidate of candidates) {
    const found = text(candidate);
    if (found !== null && STATUSES.includes(found)) {
      return found as Daily["status"];
    }
  }
  return null;
}

function percentOf(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const found = text(value);
  if (found === null) return null;
  const parsed = Number(found.replace(/%$/, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function recordIdOf(raw: Readonly<Record<string, unknown>>): string {
  return text(raw.record_id) ?? text(raw.recordId) ?? "";
}

function parentIdOf(record: Readonly<Record<string, unknown>>): string | null {
  const parents = record["父事项"];
  if (Array.isArray(parents)) {
    for (const parent of parents) {
      if (parent !== null && typeof parent === "object") {
        const id = text((parent as Record<string, unknown>).id);
        if (id !== null) return id;
      }
    }
    return null;
  }
  if (parents !== null && typeof parents === "object") {
    return text((parents as Record<string, unknown>).id);
  }
  return null;
}

interface Resolved {
  caseId: string | null;
  itemId: string | null;
}

function isArchived(record: Readonly<Record<string, unknown>>): boolean {
  const archived = record["归档"];
  if (archived === true) return true;
  const found = text(archived);
  return found === "是" || found === "true" || found === "已归档";
}

function isBigCase(record: Readonly<Record<string, unknown>>): boolean {
  const levels = record["层级"];
  const candidates = Array.isArray(levels) ? levels : [levels];
  for (const candidate of candidates) {
    const found = text(candidate);
    if (found !== null && found.includes("大事项")) return true;
  }
  return false;
}

function resolveByTitle(
  caseTitle: string | null,
  pendingRecords: readonly Readonly<Record<string, unknown>>[] | undefined,
): string | null {
  if (caseTitle === null || pendingRecords === undefined) return null;
  let matched: string | null = null;
  for (const record of pendingRecords) {
    if (!isBigCase(record)) continue;
    if (isArchived(record)) continue;
    if (text(record["标题"]) !== caseTitle) continue;
    const id = recordIdOf(record);
    if (id === "") continue;
    if (matched !== null) return null;
    matched = id;
  }
  return matched;
}

function resolve(
  itemNumber: string | null,
  caseTitle: string | null,
  pendingRecords: readonly Readonly<Record<string, unknown>>[] | undefined,
): Resolved {
  if (itemNumber !== null && pendingRecords !== undefined) {
    for (const record of pendingRecords) {
      const number = text(record["事项编号"]);
      if (number !== itemNumber) continue;
      const caseId = parentIdOf(record);
      if (caseId === null) continue;
      return { caseId, itemId: recordIdOf(record) || null };
    }
  }
  return { caseId: resolveByTitle(caseTitle, pendingRecords), itemId: null };
}

export function parseDaily(
  raw: Readonly<Record<string, unknown>>,
  pendingRecords?: readonly Readonly<Record<string, unknown>>[],
): ParseResult<Daily> {
  const itemNumber = text(raw["未完编号"]);
  const caseTitle = text(raw["大事项"]);
  const resolved = resolve(itemNumber, caseTitle, pendingRecords);
  const statusRaw = raw["当前状态"];
  const value: Daily = {
    recordId: recordIdOf(raw),
    name: firstText(raw["小事项"]),
    itemNumber,
    caseTitle,
    caseId: resolved.caseId,
    itemId: resolved.itemId,
    primary: firstText(raw["一级标签"]),
    secondary: firstText(raw["二级标签"]),
    owners: textList(raw["负责人"]),
    helpers: textList(raw["协助人"]),
    due: text(raw["计划完成日"]),
    feedbackAt: text(raw["反馈日期"]),
    progress: text(raw["进度说明"]),
    percent: percentOf(raw["完成%"]),
    status: statusOf(statusRaw),
    statusRaw,
  };
  return { ok: true, value };
}
