import { describe, expect, it } from "vitest";
import { COLS_17, writeXlsx, readXlsx, MAX_XLSX_BYTES } from "../xlsx-io/contract";
import { createMemoryStore, createWriterStore, loadXlsxFromModule, loadOpsFromModule } from "./testing";
import { createStore } from "./contract";
import { memoryFiles } from "../safe-write/testing";
import { recoverBatches } from "../safe-write/contract";
import { createTimezone } from "../timezone/contract";
import { bcFiles, NOW_ISO, ROOT, MINE } from "../../../tests/fixtures/bc";
import { parseTableFile } from "../../../tests/compat/v504/parse";

const PENDING = `${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`;
const excelFixture = () => {
  const init = bcFiles();
  const people = JSON.parse(init[`${ROOT}/people.json`]!) as { people: Record<string, unknown>[] };
  people.people.push({ id: "p_jia", name: "负责人甲", aliases: ["甲"], active: true });
  people.people.push({ id: "p_yi", name: "负责人乙", aliases: ["乙"], active: true });
  init[`${ROOT}/people.json`] = JSON.stringify(people, null, 2);
  init[`${ROOT}/bots-seed.json`] = JSON.stringify({ bots: [{ botId: "cli_placeholder_1", name: "机器人甲" }] });
  init[`${ROOT}/tables/GBOT多维表格-下属飞书身份映射-工程.json`] = JSON.stringify({
    people: [{ name: "负责人甲", feishu_label: "甲飞书", feishu_id: "fs_placeholder_1", aliases: ["甲"] }],
  });
  return init;
};
const base = { vaultName: "Excel test vault", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: MINE, source: "official-rw" as const };
const rev = (store: Awaited<ReturnType<typeof createMemoryStore>>["store"]) => store.query({ view: "options" }).revision;

function xlsx(rows: (string | number | null)[][], headers: readonly string[] = COLS_17) {
  return writeXlsx([{ name: "事项", rows: [[...headers], ...rows] }]);
}

function row17(over: Record<string, string> = {}): string[] {
  const baseRow: Record<string, string> = {
    任务属性: "未完事项", 一级目录: "工作", 二级目录: "甲公司事项", 大事件跟进: "年度税务",
    简称: "导入甲", 具体工作: "新活", 事项目标完成时间: "2026-01-20", 跟进节奏: "每周",
    完成时间预期: "2026-01-12 00:00", 完成状态: "未开始", 备注: "", 负责人: "负责人甲",
    协助人: "负责人乙", 事项编号: "", 记录ID: "", 紧急: "否", 创建时间: "",
  };
  return COLS_17.map((c) => over[c] ?? baseRow[c] ?? "");
}

describe("a007 excel 导出/上传", () => {
  it("导出文件名、17 列表头、含完成/取消/机器人、不含归档，东八区无后缀", async () => {
    const { store } = await createMemoryStore(excelFixture(), base);
    const out = await store.exportExcel();
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.value.filename).toBe("事项导出-20260105-2300.xlsx");
    const grid = await readXlsx(out.value.bytes);
    expect(grid[0]).toEqual([...COLS_17]);
    const bodies = grid.slice(1);
    const names = bodies.map((r) => r[4] ? `${r[4]}-${r[5]}` : r[5]);
    expect(names.some((n) => (n ?? "").includes("已取消"))).toBe(true);
    expect(names.some((n) => (n ?? "").includes("机器人日报"))).toBe(true);
    expect(names.some((n) => (n ?? "").includes("已删"))).toBe(false);
    const created = bodies[0]?.[16] ?? "";
    expect(created.includes("+")).toBe(false);
    expect(created.includes("T")).toBe(false);
    const urgent = new Set(bodies.map((r) => r[15]));
    expect(urgent.has("是") || urgent.has("否")).toBe(true);
    expect([...urgent].every((u) => u === "是" || u === "否")).toBe(true);
  });

  it("发布模板只有 17 列表头，预览没有可导入的数据", async () => {
    const { store } = await createMemoryStore(excelFixture(), base);
    const template = await store.excelTemplate();
    expect(template.ok).toBe(true);
    if (!template.ok) return;
    expect(await readXlsx(template.value.bytes)).toEqual([[...COLS_17]]);
    const preview = await store.previewImport(template.value.bytes);
    expect(preview).toMatchObject({
      ok: true, value: { rows: [], emptyReason: "header_only", canConfirm: false, summary: { total: 0, added: 0, examples: 0 } },
    });
  });

  it("旧模板的示例行跳过并计数，不可确认", async () => {
    const { store } = await createMemoryStore(excelFixture(), base);
    const bytes = xlsx([row17({ 简称: "【示例】测试事项" })]);
    const preview = await store.previewImport(bytes);
    expect(preview).toMatchObject({
      ok: true, value: {
        rows: [{ status: "skip", skipReason: "example" }], canConfirm: false,
        summary: { total: 1, added: 0, skipped: 1, errors: 0, examples: 1 },
      },
    });
  });

  it("超过 5MB → xlsx_too_large；坏字节 → xlsx_invalid", async () => {
    const { store } = await createMemoryStore(excelFixture(), base);
    const big = new Uint8Array(MAX_XLSX_BYTES + 1);
    const too = await store.previewImport(big);
    expect(too.ok).toBe(false);
    if (!too.ok) expect(too.error.code).toBe("xlsx_too_large");
    const bad = await store.previewImport(new Uint8Array([1, 2, 3, 4]));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("xlsx_invalid");
  });

  it("预览新增行确认写入；00:00 保留；原名映射飞书名", async () => {
    const { store, files } = await createWriterStore(excelFixture(), base);
    const bytes = xlsx([row17({ 负责人: "甲" })]);
    const preview = await store.previewImport(bytes);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.value.canConfirm).toBe(true);
    const neu = preview.value.rows.find((r) => r.status === "new");
    expect(neu?.owners?.[0]?.display).toBe("甲飞书");
    expect(neu?.due).toBe("2026-01-12T00:00:00.000+08:00");
    const applied = await store.apply({ kind: "excel.import", expectRevision: rev(store), items: [neu!.input!] });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.imported).toHaveLength(1);
    const text = await files.read(PENDING);
    const parsed = parseTableFile(text, PENDING);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const imported = parsed.file.records.find((record) => record.record_id === applied.imported![0]);
    expect(imported).toMatchObject({
      标题: "导入甲-新活", 负责人: ["甲飞书"], 计划完成时间: "2026-01-12T00:00:00.000+08:00",
    });
  });

  it("有记录ID/编号则跳过；库内同大事项+名称跳过；未知大事项报错且不新建", async () => {
    const { store } = await createWriterStore(excelFixture(), base);
    const withId = await store.previewImport(xlsx([row17({ 记录ID: "rec_existing", 简称: "带ID" })]));
    expect(withId.ok && withId.value.rows[0]?.skipReason === "exists_id").toBe(true);
    const dup = await store.previewImport(xlsx([row17({ 简称: "税务", 具体工作: "整理票据", 大事件跟进: "年度税务" })]));
    expect(dup.ok && dup.value.rows[0]?.skipReason === "exists_name").toBe(true);
    const unknown = await store.previewImport(xlsx([row17({ 大事件跟进: "不存在的大事项", 简称: "新事项甲" })]));
    expect(unknown.ok && unknown.value.rows[0]?.status === "error").toBe(true);
    const casesBefore = store.query({ view: "options" }).options.cases.length;
    if (unknown.ok) {
      const r = await store.apply({ kind: "excel.import", expectRevision: rev(store), items: unknown.value.rows.filter((x) => x.input).map((x) => x.input!) });
      expect(r).toMatchObject({ ok: false, error: { code: "import_has_errors" } });
    }
    expect(store.query({ view: "options" }).options.cases.length).toBe(casesBefore);
  });

  it("旧 16 列可预览；说明/# /空行跳过", async () => {
    const { store } = await createMemoryStore(excelFixture(), base);
    const headers = ["事项编号", "记录ID", "任务属性", "一级目录", "二级目录", "大事项", "事项", "目标完成时间", "跟进节奏", "完成时间预期", "完成状态", "紧急", "负责人", "协助人", "备注", "创建时间"];
    const bytes = writeXlsx([{ name: "事项", rows: [
      headers,
      ["说明这行应跳过", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
      ["#注释", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
      Array(16).fill(""),
      ["", "", "临时追加", "工作", "乙公司", "", "16列新事项", "2026-02-01", "每周", "2026-02-02", "未开始", "否", "负责人甲", "", "", ""],
    ] }]);
    const preview = await store.previewImport(bytes);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.value.mode).toBe("v16");
    expect(preview.value.summary.added).toBe(1);
    expect(preview.value.rows[0]?.name).toBe("16列新事项");
  });

  it("中途失败整批回滚，不留下半批事项（bug 15）", async () => {
    const init = excelFixture();
    init[".obsidian/community-plugins.json"] = JSON.stringify(["bigcase-manager-three"]);
    const filesPort = memoryFiles(init);
    const pendingBefore = await filesPort.read(PENDING);
    const metadataPath = `${ROOT}/excel-local.json`;
    let committedItemsBeforeFault = false;
    const faultyFiles = {
      ...filesPort,
      async rename(from: string, to: string) {
        if (to === metadataPath && /\.tmp-\d+$/.test(from)) {
          const pending = await filesPort.read(PENDING);
          committedItemsBeforeFault = pending.includes("回滚甲") && pending.includes("回滚乙");
          throw new Error("Injected metadata rename failure");
        }
        await filesPort.rename!(from, to);
      },
    };
    const store = await createStore({
      files: faultyFiles, vaultName: base.vaultName, deviceId: base.deviceId,
      clock: createTimezone({ now: () => new Date(NOW_ISO), deviceTimeZone: "America/Sao_Paulo" }),
      mine: MINE, initialSource: "official-rw", recover: recoverBatches, loadXlsx: loadXlsxFromModule, loadOps: loadOpsFromModule,
    });
    expect((await store.claimWriter()).ok).toBe(true);
    const bytes = xlsx([row17({ 简称: "回滚甲", 具体工作: "一" }), row17({ 简称: "回滚乙", 具体工作: "" })]);
    const preview = await store.previewImport(bytes);
    expect(preview.ok && preview.value.canConfirm).toBe(true);
    const items = preview.ok ? preview.value.rows.filter((r) => r.input).map((r) => r.input!) : [];
    const applied = await store.apply({ kind: "excel.import", expectRevision: store.query({ view: "options" }).revision, items });
    expect(applied).toMatchObject({ ok: false, error: { code: "io_failed" } });
    expect(committedItemsBeforeFault).toBe(true);
    expect(await filesPort.read(PENDING)).toBe(pendingBefore);
    await expect(filesPort.read(metadataPath)).rejects.toThrow("ENOENT");
  });
});
