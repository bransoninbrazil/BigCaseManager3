/** 0.0.7：未完事项+临时追加（含完成/取消/仅机器人，不含归档/日常/例行/大事项行）导出 17 列。 */
import type { Snapshot } from "../../repo/contract";
import type { ExcelFile, Result } from "../../store/contract";
import type { TimezonePort } from "../../timezone/contract";
import { STORAGE_TIME_ZONE } from "../../timezone/contract";
import { FILES } from "../../repo/contract";
import { parseItem, parseTable, parseExcelLocal } from "../../schema/contract";
import { createPeople } from "../../people/contract";
import { partsOf } from "./plan-item-title";
import type { XlsxIo } from "../../xlsx-io/contract";

function textOf(snap: Snapshot, key: keyof Snapshot["files"]): string | null {
  return snap.files[key]?.text ?? null;
}

function displayOf(name: string, people: ReturnType<typeof createPeople>): string {
  const hit = people.resolve(name);
  return hit.kind === "person" || hit.kind === "bot" ? hit.display : name;
}

function joinNames(names: readonly string[], people: ReturnType<typeof createPeople>): string {
  return names.map((n) => displayOf(n, people)).filter((n) => n !== "").join("、");
}

function wallClock(clock: TimezonePort, xlsx: XlsxIo, value: string | null, withTime: boolean): string {
  if (value === null || value.trim() === "") return "";
  if (!value.includes("T")) return value.slice(0, 10);
  const wall = clock.formatLocal(value, STORAGE_TIME_ZONE, withTime ? "datetime" : "date");
  return xlsx.formatExportInstant(wall.replace("T", " "), withTime);
}

function fileStamp(clock: TimezonePort): string {
  const wall = clock.formatLocal(clock.now().toISOString(), STORAGE_TIME_ZONE, "datetime");
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(wall);
  if (m === null) {
    const iso = clock.storageIso(clock.now());
    const s = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
    if (s === null) return "00000000-0000";
    return `${s[1]}${s[2]}${s[3]}-${s[4]}${s[5]}`;
  }
  return `${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}`;
}

export function buildExcelExport(snap: Snapshot, clock: TimezonePort, xlsx: XlsxIo): Result<ExcelFile> {
  const pendingText = textOf(snap, "pending");
  const table = pendingText === null ? null : parseTable(pendingText, FILES.pending.relative);
  if (table !== null && !table.ok) return { ok: false, error: { code: "parse_failed", field: "pending" } };
  const people = createPeople(textOf(snap, "people"), textOf(snap, "botsSeed"), textOf(snap, "peopleLocal"), textOf(snap, "identity"));
  const abbrOnly = new Set(Object.keys(parseExcelLocal(textOf(snap, "excelLocal")).abbrOnly));
  const cases = new Map<string, string>();
  const items = [];
  for (const rec of table?.value.records ?? []) {
    const parsed = parseItem(rec);
    if (!parsed.ok) continue;
    if (!("recordId" in parsed.value)) {
      cases.set(parsed.value.caseId, parsed.value.name);
      continue;
    }
    if (parsed.value.archived) continue;
    items.push(parsed.value);
  }
  const rows: (string | number | null)[][] = [ [...xlsx.COLS_17] ];
  for (const item of items) {
    const parts = partsOf(item.name, abbrOnly.has(item.recordId));
    const caseName = item.kind === "临时追加" && (item.caseId === null || !cases.has(item.caseId))
      ? "临时追加"
      : (item.caseId !== null ? (cases.get(item.caseId) ?? "") : "");
    rows.push([
      item.kind === "临时追加" ? "临时追加" : "未完事项",
      item.primary,
      item.secondary,
      caseName,
      parts.short,
      parts.work,
      wallClock(clock, xlsx, item.target, false),
      item.rhythm ?? "",
      wallClock(clock, xlsx, item.due, true),
      item.status,
      item.note,
      joinNames(item.owners, people),
      joinNames(item.helpers, people),
      item.number,
      item.recordId,
      item.urgent ? "是" : "否",
      wallClock(clock, xlsx, item.createdAt, true),
    ]);
  }
  const bytes = xlsx.writeXlsx([{ name: xlsx.XLSX_SHEET_ITEMS, rows }]);
  return { ok: true, value: { filename: `事项导出-${fileStamp(clock)}.xlsx`, bytes } };
}
