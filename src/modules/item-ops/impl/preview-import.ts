/** 0.0.7：解析 17/16 列 xlsx，对照当前库生成预览。不写文件。 */
import type { Snapshot } from "../../repo/contract";
import type { ImportPerson, ImportPreview, ImportPreviewRow, Item, ItemInput, Result, Status } from "../../store/contract";
import type { TimezonePort } from "../../timezone/contract";
import { STORAGE_TIME_ZONE } from "../../timezone/contract";
import { FILES } from "../../repo/contract";
import { parseItem, parseTable } from "../../schema/contract";
import { createCatalogStore } from "../../catalog-store/contract";
import { createPeople, isNonPersonName } from "../../people/contract";
import { titleOf } from "./plan-item-title";
import type { ColumnMap, XlsxIo } from "../../xlsx-io/contract";

const STATUSES: readonly Status[] = ["未开始", "进行中", "延期", "完成", "取消"];
const NAME_SPLIT = /[、,，;；/]/;
const DASH_RE = /[-－—]/;

function textOf(snap: Snapshot, key: keyof Snapshot["files"]): string | null {
  return snap.files[key]?.text ?? null;
}

function splitPeople(raw: string): string[] {
  return raw.split(NAME_SPLIT).map((s) => s.trim()).filter((s) => s !== "");
}

function isIgnorable(row: readonly string[]): boolean {
  if (row.every((c) => c.trim() === "")) return true;
  const first = (row[0] ?? "").trim();
  return first.startsWith("说明") || first.startsWith("#");
}

function exampleOf(short: string, work: string, merged: string): boolean {
  const s = short.trim() !== "" ? short : (work.trim() !== "" ? work : merged);
  return s.startsWith("【示例】");
}

function storeInstant(clock: TimezonePort, xlsx: XlsxIo, raw: string, withTime: boolean): { ok: true; value: string | null } | { ok: false; error: string } {
  const t = raw.trim();
  if (t === "") return { ok: true, value: null };
  const inst = xlsx.parseImportInstant(t, withTime);
  if (inst === null) return { ok: false, error: withTime ? "完成时间预期格式不对" : "事项目标完成时间须为日期" };
  if (!withTime || inst.time === null) return { ok: true, value: inst.date };
  const conv = clock.fromLocal(inst.date, inst.time, STORAGE_TIME_ZONE);
  if (!conv.ok) return { ok: false, error: "完成时间预期无法按存储时区理解" };
  return { ok: true, value: conv.iso };
}

function kindOf(raw: string): Item["kind"] | null {
  const s = raw.trim();
  if (s === "" || s === "未完事项") return "未完事项";
  if (s === "临时追加" || s === "临时追加事项") return "临时追加";
  return null;
}

function statusOf(raw: string): Status | null {
  const s = raw.trim();
  if (s === "") return "未开始";
  return (STATUSES as readonly string[]).includes(s) ? s as Status : null;
}

function urgentOf(raw: string): boolean | null {
  const s = raw.trim();
  if (s === "" || s === "否") return false;
  if (s === "是") return true;
  return null;
}

function resolvePeople(raw: string, people: ReturnType<typeof createPeople>): { list: ImportPerson[]; error?: string } {
  const list: ImportPerson[] = [];
  for (const name of splitPeople(raw)) {
    if (isNonPersonName(name)) return { list, error: `「${name}」不是人名` };
    const hit = people.resolve(name);
    if (hit.kind === "non_person") return { list, error: `「${name}」不是人名` };
    if (hit.kind === "unresolved") return { list, error: `未识别人名「${name}」` };
    list.push({ raw: name, display: hit.display, resolved: true });
  }
  return { list };
}

interface Lib {
  byId: Set<string>;
  byNumber: Set<string>;
  byCaseName: Set<string>;
  cases: Map<string, { id: string; count: number; archived: boolean }>;
  secondaries: Map<string, ReadonlySet<string>>;
  primaries: Set<string>;
}

function libraryOf(snap: Snapshot): Lib | null {
  const pendingText = textOf(snap, "pending");
  const table = pendingText === null ? null : parseTable(pendingText, FILES.pending.relative);
  if (table !== null && !table.ok) return null;
  const catalog = createCatalogStore(textOf(snap, "categories"), textOf(snap, "catalog")).read();
  const primaries = new Set(catalog.nodes.map((n) => n.primary));
  const secondaries = new Map(catalog.nodes.map((n) => [n.primary, new Set(n.secondaries)] as const));
  const byId = new Set<string>();
  const byNumber = new Set<string>();
  const byCaseName = new Set<string>();
  const cases = new Map<string, { id: string; count: number; archived: boolean }>();
  const items: { id: string; number: string; name: string; caseId: string | null }[] = [];
  for (const rec of table?.value.records ?? []) {
    const parsed = parseItem(rec);
    if (!parsed.ok) continue;
    if (!("recordId" in parsed.value)) {
      const k = parsed.value;
      const prev = cases.get(k.name);
      cases.set(k.name, { id: k.caseId, count: (prev?.count ?? 0) + 1, archived: k.archived });
      continue;
    }
    const it = parsed.value;
    if (it.archived) continue;
    items.push({ id: it.recordId, number: it.number, name: it.name, caseId: it.caseId });
  }
  const caseNameById = new Map<string, string>();
  for (const [name, v] of cases) caseNameById.set(v.id, name);
  for (const it of items) {
    byId.add(it.id);
    if (it.number.trim() !== "") byNumber.add(it.number.trim());
    const caseName = it.caseId === null ? "" : (caseNameById.get(it.caseId) ?? "");
    byCaseName.add(`${caseName}\0${it.name}`);
  }
  return { byId, byNumber, byCaseName, cases, secondaries, primaries };
}

function rowName(xlsx: XlsxIo, mode: "v17" | "v16", map: ColumnMap, row: readonly string[]): { short: string; work: string; name: string } {
  if (mode === "v16") {
    const name = xlsx.cell(row, map, "事项").trim();
    return { short: "", work: name, name };
  }
  const short = xlsx.cell(row, map, "简称").trim();
  let work = xlsx.cell(row, map, "具体工作").trim();
  if (short !== "" && work !== "" && (work === `${short}-${work.replace(/^.*?[-－—]/, "")}` || work.startsWith(`${short}-`) || work.startsWith(`${short}－`) || work.startsWith(`${short}—`))) {
    return { short: "", work, name: work };
  }
  return { short, work, name: titleOf(short, work) };
}

function classifyRow(
  rowNo: number, raw: readonly string[], map: ColumnMap, mode: "v17" | "v16",
  lib: Lib, people: ReturnType<typeof createPeople>, clock: TimezonePort, xlsx: XlsxIo, seen: Set<string>,
): ImportPreviewRow {
  const base: ImportPreviewRow = { row: rowNo, status: "error" };
  const kindRaw = xlsx.cell(raw, map, "任务属性");
  const kind = kindOf(kindRaw);
  const shortWork = rowName(xlsx, mode, map, raw);
  if (exampleOf(shortWork.short, shortWork.work, shortWork.name)) {
    return { ...base, status: "skip", skipReason: "example", name: shortWork.name };
  }
  const id = xlsx.cell(raw, map, "记录ID");
  const no = xlsx.cell(raw, map, "事项编号");
  if (id !== "" || no !== "") {
    return { ...base, status: "skip", skipReason: "exists_id", name: shortWork.name };
  }
  const errors: string[] = [];
  if (kind === null) errors.push("任务属性无法识别");
  const primary = xlsx.cell(raw, map, "一级目录");
  if (primary === "") errors.push("一级目录必填");
  else if (!lib.primaries.has(primary)) errors.push("一级目录不在当前目录中");
  const secondary = xlsx.cell(raw, map, "二级目录");
  if (secondary !== "" && primary !== "" && lib.primaries.has(primary)) {
    const allowed = lib.secondaries.get(primary);
    if (allowed === undefined || !allowed.has(secondary)) errors.push("二级目录不在该一级下");
  }
  if (shortWork.short === "" && shortWork.work === "") errors.push("简称和具体工作至少填一项");
  if (DASH_RE.test(shortWork.short)) errors.push("简称不能包含横线");
  const caseName = xlsx.cell(raw, map, "大事件跟进") || xlsx.cell(raw, map, "大事项");
  let caseId: string | null = null;
  if (kind === "未完事项") {
    if (caseName === "") errors.push("未完事项必须填写大事件跟进");
    else {
      const hit = lib.cases.get(caseName);
      if (hit === undefined || hit.archived) errors.push("找不到该大事项（不会自动新建）");
      else if (hit.count > 1) errors.push("大事项名称重复，无法唯一匹配");
      else caseId = hit.id;
    }
  } else if (kind === "临时追加" && caseName !== "" && caseName !== "临时追加") {
    const hit = lib.cases.get(caseName);
    if (hit === undefined || hit.archived) errors.push("找不到该大事项（不会自动新建）");
    else if (hit.count > 1) errors.push("大事项名称重复，无法唯一匹配");
    else caseId = hit.id;
  }
  const key = `${caseName === "临时追加" ? "" : caseName}\0${shortWork.name}`;
  if (shortWork.name !== "" && lib.byCaseName.has(key)) {
    return { ...base, status: "skip", skipReason: "exists_name", name: shortWork.name, caseName, short: shortWork.short, work: shortWork.work, kind: kind ?? undefined };
  }
  if (shortWork.name !== "" && seen.has(key)) errors.push("文件内大事项+名称重复");
  const rhythmRaw = xlsx.cell(raw, map, "跟进节奏");
  const rhythm = rhythmRaw === "" || rhythmRaw === "/" ? null : rhythmRaw;
  const targetRes = storeInstant(clock, xlsx, xlsx.cell(raw, map, "事项目标完成时间") || xlsx.cell(raw, map, "目标完成时间"), false);
  const dueRes = storeInstant(clock, xlsx, xlsx.cell(raw, map, "完成时间预期"), true);
  if (!targetRes.ok) errors.push(targetRes.error);
  if (!dueRes.ok) errors.push(dueRes.error);
  const due = dueRes.ok ? dueRes.value : null;
  const target = targetRes.ok ? targetRes.value : null;
  if ((rhythm ?? "") === "" && due === null) errors.push("跟进节奏和完成时间预期至少填一个");
  const status = statusOf(xlsx.cell(raw, map, "完成状态") || xlsx.cell(raw, map, "状态"));
  if (status === null) errors.push("完成状态无法识别");
  const urgent = urgentOf(xlsx.cell(raw, map, "紧急"));
  if (urgent === null) errors.push("紧急只允许是或否");
  const owners = resolvePeople(xlsx.cell(raw, map, "负责人"), people);
  const helpers = resolvePeople(xlsx.cell(raw, map, "协助人"), people);
  if (owners.error) errors.push(owners.error);
  if (helpers.error) errors.push(helpers.error);
  if (kind === "临时追加" && owners.list.length === 0) errors.push("临时追加必须有负责人");
  const note = xlsx.cell(raw, map, "备注");
  const preview: ImportPreviewRow = {
    ...base, kind: kind ?? undefined, primary, secondary, caseName, short: shortWork.short, work: shortWork.work,
    name: shortWork.name, target, rhythm, due, statusText: status ?? undefined, note,
    owners: owners.list, helpers: helpers.list, urgent: urgent ?? false,
  };
  if (errors.length > 0) return { ...preview, status: "error", error: errors[0] };
  if (kind === null || status === null || urgent === null) return { ...preview, status: "error", error: "校验失败" };
  seen.add(key);
  const input: ItemInput = {
    kind, short: shortWork.short, work: shortWork.work, caseId, primary, secondary,
    owners: owners.list.map((p) => p.display), helpers: helpers.list.map((p) => p.display),
    due, target, rhythm, status, note, urgent,
  };
  return { ...preview, status: "new", input };
}

export async function buildImportPreview(bytes: Uint8Array, snap: Snapshot, clock: TimezonePort, xlsx: XlsxIo): Promise<Result<ImportPreview>> {
  if (bytes.byteLength > xlsx.MAX_XLSX_BYTES) return { ok: false, error: { code: "xlsx_too_large" } };
  let grid: string[][];
  try { grid = await xlsx.readXlsx(bytes); }
  catch { return { ok: false, error: { code: "xlsx_invalid" } }; }
  if (grid.length === 0) return { ok: false, error: { code: "xlsx_invalid" } };
  const headers = grid[0] ?? [];
  const mapped = xlsx.mapColumns(headers);
  if (mapped === null) return { ok: false, error: { code: "xlsx_invalid" } };
  const lib = libraryOf(snap);
  if (lib === null) return { ok: false, error: { code: "parse_failed", field: "pending" } };
  const people = createPeople(textOf(snap, "people"), textOf(snap, "botsSeed"), textOf(snap, "peopleLocal"), textOf(snap, "identity"));
  const rows: ImportPreviewRow[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < grid.length; i += 1) {
    const raw = grid[i] ?? [];
    if (isIgnorable(raw)) continue;
    rows.push(classifyRow(i + 1, raw, mapped, mapped.mode, lib, people, clock, xlsx, seen));
  }
  const examples = rows.filter((r) => r.skipReason === "example").length;
  const skipped = rows.filter((r) => r.status === "skip").length;
  const errors = rows.filter((r) => r.status === "error").length;
  const added = rows.filter((r) => r.status === "new").length;
  const empty = added === 0 && errors === 0;
  const emptyReason: ImportPreview["emptyReason"] = empty ? (rows.length === 0 ? (grid.length <= 1 ? "header_only" : "no_rows") : "no_rows") : undefined;
  return {
    ok: true,
    value: {
      mode: mapped.mode, empty, emptyReason,
      summary: { total: rows.length, added, skipped, errors, examples },
      exampleHint: examples > 0 ? "请删除【示例】行后再上传" : undefined,
      rows, canConfirm: errors === 0 && added > 0,
    },
  };
}
