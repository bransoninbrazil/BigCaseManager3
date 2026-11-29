/** 0.1.0 / 23.1-18：归档识别。菜单归档 ≠ 删除；两者都从列表/日历/当下/Excel/导出/计数隐藏；归档不进回收站、不报 trash_vs_table。只用占位名。 */
import { describe, expect, it } from "vitest";
import { createMemoryStore, createWriterStore } from "./testing";
import { readXlsx } from "../xlsx-io/contract";
import { FILES } from "../repo/contract";
import { parseItem, parseTable } from "../schema/contract";
import { bcFiles, NOW_ISO, MINE, ROOT } from "../../../tests/fixtures/bc";
import type { Store, FlowResult, CalendarResult, TodayResult, ExcelResult, CatalogResult, TrashResult, DoneResult } from "./contract";

const fixtureFiles = () => {
  const init = bcFiles();
  const people = JSON.parse(init[`${ROOT}/people.json`]!) as { people: Record<string, unknown>[] };
  people.people.push({ id: "p_jia", name: "负责人甲", aliases: ["甲"], active: true });
  init[`${ROOT}/people.json`] = JSON.stringify(people, null, 2);
  return init;
};
const base = { vaultName: "Workflow test", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: [...MINE, "负责人甲"] };
const rev = (store: Store) => store.query({ view: "options" }).revision;

function hiddenFromViews(store: Store, id: string): void {
  const flow = store.query({ view: "flow", who: "all", primary: null, priority: false, status: "all" }) as FlowResult;
  expect(flow.rows.some((r) => r.recordId === id)).toBe(false);
  const done = store.query({ view: "done", who: "all", primary: null, priority: false }) as DoneResult;
  expect(done.rows.some((r) => r.recordId === id)).toBe(false);
  const today = store.query({ view: "today", who: "all", primary: null, priority: false }) as TodayResult;
  expect(today.cards.some((c) => c.groups.some((g) => g.rows.some((r) => r.recordId === id)))).toBe(false);
  const cal = store.query({ view: "calendar", who: "all", mode: "month", anchor: "2026-01" }) as CalendarResult;
  expect(cal.cells.some((c) => c.items.some((r) => r.recordId === id))).toBe(false);
  const excel = store.query({ view: "excel", primary: null, priority: false, who: "all", status: "all", search: "", sort: null, filters: {} }) as ExcelResult;
  expect(excel.rows.some((r) => r.recordId === id)).toBe(false);
  const cat = store.query({ view: "catalog" }) as CatalogResult;
  // 目录按条计不含归档；不要求扫标题，只确认没有以该 id 为条目
  expect(cat.rows.some((r) => r.id === `c:${id}` || r.id.endsWith(`/${id}`))).toBe(false);
}

async function createItem(store: Store, work: string): Promise<string> {
  const r = await store.apply({
    kind: "item.create",
    expectRevision: rev(store),
    input: {
      kind: "未完事项", short: "归档核", work, caseId: "recC1", primary: "工作", secondary: "甲公司事项",
      owners: ["负责人甲"], helpers: [], due: "2026-01-08T10:00:00.000+08:00", target: null, rhythm: null,
      status: "进行中", note: "", urgent: false,
    },
  });
  expect(r.ok).toBe(true);
  if (!r.ok || !r.created?.recordId) throw new Error("create failed");
  return r.created.recordId;
}

async function pendingRec(files: { read: (p: string) => Promise<string> }, id: string): Promise<Record<string, unknown>> {
  const text = await files.read(`${ROOT}/${FILES.pending.relative}`);
  const table = parseTable(text, FILES.pending.relative);
  if (!table.ok) throw new Error("pending parse");
  const rec = table.value.records.find((r) => r.record_id === id);
  if (!rec) throw new Error(`missing ${id}`);
  return rec as Record<string, unknown>;
}

describe("a010 23.1-18 归档识别", () => {
  it("菜单归档：archived:true，不进回收站，视图与导出都隐藏，inspect 不报 trash_vs_table", async () => {
    const { store, files } = await createWriterStore(fixtureFiles(), base);
    const id = await createItem(store, "菜单归档甲");
    const arch = await store.apply({ kind: "item.archive", ref: { recordId: id }, expectRevision: rev(store) });
    expect(arch.ok).toBe(true);
    const rec = await pendingRec(files, id);
    expect(rec["archived"]).toBe(true);
    expect(String(rec["旧状态"] ?? "")).not.toContain("已删除/归档");
    hiddenFromViews(store, id);
    const trash = store.query({ view: "trash", kind: "all" }) as TrashResult;
    expect(trash.rows.some((r) => r.itemIds?.includes(id) || r.trashId.includes(id))).toBe(false);
    const exported = await store.exportExcel();
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      const grid = await readXlsx(exported.value.bytes);
      const idIdx = grid[0]?.indexOf("记录ID") ?? 14;
      expect(grid.slice(1).some((row) => String(row[idIdx]) === id)).toBe(false);
    }
    const issues = store.inspectData().issues.filter((i) => i.code === "trash_vs_table" && i.message.includes(id));
    expect(issues).toEqual([]);
    const parsed = parseItem(rec);
    expect(parsed.ok && "recordId" in parsed.value && parsed.value.archived).toBe(true);
  });

  it("删除：主表 archived + 旧状态已删除/归档，进入回收站，视图隐藏；可 trash.restore", async () => {
    const { store, files } = await createWriterStore(fixtureFiles(), base);
    const id = await createItem(store, "删除项甲");
    const del = await store.apply({ kind: "item.delete", ref: { recordId: id }, expectRevision: rev(store) });
    expect(del.ok).toBe(true);
    if (!del.ok) return;
    const rec = await pendingRec(files, id);
    expect(rec["archived"]).toBe(true);
    expect(rec["旧状态"]).toBe("已删除/归档");
    hiddenFromViews(store, id);
    const trash = store.query({ view: "trash", kind: "all" }) as TrashResult;
    const entry = trash.rows.find((r) => r.itemIds?.includes(id) || r.trashId === del.trashId);
    expect(entry).toBeTruthy();
    const issues = store.inspectData().issues.filter((i) => i.code === "trash_vs_table" && i.message.includes(id));
    expect(issues).toEqual([]);
    const restored = await store.apply({ kind: "trash.restore", trashId: entry!.trashId, expectRevision: rev(store) });
    expect(restored.ok).toBe(true);
    const flow = store.query({ view: "flow", who: "all", primary: null, priority: false, status: "open" }) as FlowResult;
    expect(flow.rows.some((r) => r.recordId === id)).toBe(true);
  });

  it("夹具 recI7（旧状态 已删除/归档）视为归档，不在未完/完成/日历/当下/Excel", async () => {
    const { store } = await createMemoryStore(fixtureFiles(), base);
    hiddenFromViews(store, "recI7");
  });

  it("仅 旧状态=归档（无 archived 字段）parse 与列表均识别为归档", async () => {
    const files = fixtureFiles();
    const path = `${ROOT}/${FILES.pending.relative}`;
    const table = JSON.parse(files[path]!);
    table.records.push({
      record_id: "recArchOnly", 层级: ["事项"], 标题: "归档仅旧状态", 事项编号: "U-W-00999",
      一级标签: ["工作"], 二级标签: ["乙公司"], 负责人: ["负责人甲"], 协助人: [],
      状态: ["进行中"], 旧状态: "归档", 任务属性: ["未完事项"],
    });
    files[path] = JSON.stringify(table);
    const { store, files: port } = await createMemoryStore(files, base);
    const parsed = parseItem(await pendingRec(port, "recArchOnly"));
    expect(parsed.ok && "recordId" in parsed.value && parsed.value.archived).toBe(true);
    hiddenFromViews(store, "recArchOnly");
    const trash = store.query({ view: "trash", kind: "all" }) as TrashResult;
    expect(trash.rows.some((r) => r.itemIds?.includes("recArchOnly"))).toBe(false);
  });
});
