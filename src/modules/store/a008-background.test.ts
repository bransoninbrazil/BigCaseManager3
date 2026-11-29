// a-008：排单幂等、缺号等待与 gap、misfiled、整批回滚不写回执、people_* 不改 people.json、
// identity 拒电话邮箱、只读 load 不写文件、归档核对后才移。只用占位名。
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashTree, memoryFiles } from "../safe-write/testing";
import { createMemoryStore, createWriterStore } from "./testing";
import { bcFiles, MINE, NOW_ISO, ROOT } from "../../../tests/fixtures/bc";
import { COLS_17, writeXlsx } from "../xlsx-io/contract";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const orderFiles = () => {
  const init = bcFiles();
  const people = JSON.parse(init[`${ROOT}/people.json`]!) as { people: Record<string, unknown>[] };
  people.people.push({ id: "p_jia", name: "负责人甲", aliases: ["甲"], active: true });
  people.people.push({ id: "p_yi", name: "负责人乙", aliases: ["乙"], active: true });
  init[`${ROOT}/people.json`] = JSON.stringify(people, null, 2);
  return init;
};

const base = { vaultName: "TestVault", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: [...MINE, "负责人甲", "负责人乙"], source: "official-rw" as const };

function order(partial: Record<string, unknown>): string {
  return JSON.stringify({
    schema: "bigcase-order/v1",
    order_id: "ord_1",
    source: "gbot",
    source_seq: 1,
    created_at: "2026-01-05T22:00:00.000+08:00",
    author: "机器人甲",
    op: "create",
    table: "未完事项管理清单",
    set: {
      任务属性: "临时追加",
      标题: "占位-测试事项",
      简称: "占位",
      具体工作: "测试事项",
      一级标签: "工作",
      二级标签: "乙公司",
      负责人: ["负责人甲"],
      计划完成时间: "2026-02-01T00:00:00.000+08:00",
    },
    ...partial,
  });
}

async function receipts(port: { read: (p: string) => Promise<string> }, day = "2026-01-05"): Promise<Record<string, unknown>[]> {
  try {
    const text = await port.read(`${ROOT}/orders-receipts/${day}.jsonl`);
    return text.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  } catch {
    return [];
  }
}

describe("a008 排单与后台", () => {
  it("同一 order_id 第二次为 duplicate，不改表", async () => {
    const files = orderFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] = `${order({ order_id: "ord_dup" })}\n${order({ order_id: "ord_dup", source_seq: 2 })}\n`;
    const { store, files: port } = await createWriterStore(files, base);
    const before = sha(await port.read(`${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`));
    const tick = await store.tickBackground();
    expect(tick.ok).toBe(true);
    const rows = await receipts(port);
    expect(rows.some((r) => r.order_id === "ord_dup" && r.status === "applied")).toBe(true);
    expect(rows.some((r) => r.order_id === "ord_dup" && r.status === "duplicate")).toBe(true);
    const mid = sha(await port.read(`${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`));
    expect(mid).not.toBe(before);
    const tick2 = await store.tickBackground();
    expect(tick2.ok).toBe(true);
    const later = await receipts(port);
    expect(later.filter((r) => r.order_id === "ord_dup" && r.status === "duplicate").length).toBeGreaterThanOrEqual(1);
    expect(sha(await port.read(`${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`))).toBe(mid);
  });

  it("缺号先等待，10 分钟后才 gap，并且停下该来源", async () => {
    const files = orderFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] =
      `${order({ order_id: "ord_a", source_seq: 1 })}\n${order({ order_id: "ord_c", source_seq: 3 })}\n`;
    const nowRef = { iso: NOW_ISO };
    const { store, files: port } = await createWriterStore(files, { ...base, nowRef });
    const t1 = await store.tickBackground();
    expect(t1.ok).toBe(true);
    const rows1 = await receipts(port);
    expect(rows1.some((r) => r.order_id === "ord_a" && r.status === "applied")).toBe(true);
    expect(rows1.some((r) => r.status === "gap")).toBe(false);
    expect(rows1.some((r) => r.order_id === "ord_c" && r.status === "applied")).toBe(false);
    nowRef.iso = "2026-01-05T15:09:30.000Z";
    const beforeGap = await store.tickBackground();
    expect(beforeGap.ok && beforeGap.value.orders.gap).toEqual([]);
    nowRef.iso = "2026-01-05T15:11:00.000Z";
    const t2 = await store.tickBackground();
    expect(t2.ok).toBe(true);
    if (t2.ok) expect(t2.value.orders.gap.some((g) => g.source === "gbot" && g.seq === 2)).toBe(true);
    const rows2 = await receipts(port);
    expect(rows2.some((r) => r.status === "gap" && r.source_seq === 2)).toBe(true);
    expect(rows2.some((r) => r.order_id === "ord_c" && r.status === "applied")).toBe(false);
  });

  it("source 与目录不符 → misfiled，不消耗序号", async () => {
    const files = orderFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] = `${order({ order_id: "ord_mis", source: "calendar", source_seq: 1 })}\n`;
    const { store, files: port } = await createWriterStore(files, base);
    const tick = await store.tickBackground();
    expect(tick.ok).toBe(true);
    if (tick.ok) expect(tick.value.orders.misfiled).toBeGreaterThanOrEqual(1);
    const rows = await receipts(port);
    expect(rows.some((r) => r.status === "misfiled" && r.order_id === "ord_mis")).toBe(true);
    const status = JSON.parse(await port.read(`${ROOT}/plugin-status.json`)) as { orders_cursor?: Record<string, number> };
    expect(status.orders_cursor?.["gbot"] ?? 0).toBe(0);
  });

  it("写表失败则不写回执，本轮全停，表不变", async () => {
    const files = orderFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] =
      `${order({ order_id: "ord_x", source_seq: 1 })}\n${order({ order_id: "ord_y", source_seq: 2 })}\n`;
    const { store, files: port } = await createWriterStore(files, base);
    const table = `${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`;
    const before = sha(await port.read(table));
    const write = port.write.bind(port);
    port.write = (path, data) => {
      if (path.startsWith(`${table}.tmp-`)) throw new Error("injected table write failure");
      return write(path, data);
    };
    const tick = await store.tickBackground();
    expect(tick.ok).toBe(true);
    if (tick.ok) {
      expect(tick.value.orders.stopped).toBe(true);
      expect(tick.value.orders.applied).toBe(0);
    }
    await expect(port.read(`${ROOT}/orders-receipts/2026-01-05.jsonl`)).rejects.toBeTruthy();
    expect(sha(await port.read(`${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`))).toBe(before);
  });

  it("people_add 后 people.json 哈希不变", async () => {
    const files = orderFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] = `${order({
      order_id: "ord_ppl", op: "people_add", table: "people",
      set: { name: "负责人丙", aliases: ["丙"] },
    })}\n`;
    const { store, files: port } = await createWriterStore(files, base);
    const before = sha(await port.read(`${ROOT}/people.json`));
    const tick = await store.tickBackground();
    expect(tick.ok).toBe(true);
    const rows = await receipts(port);
    expect(rows.some((r) => r.order_id === "ord_ppl" && r.status === "applied")).toBe(true);
    expect(sha(await port.read(`${ROOT}/people.json`))).toBe(before);
  });

  it("identity_upsert 含电话或邮箱 → invalid，不写 identity.json", async () => {
    const files = orderFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] =
      `${order({ order_id: "ord_id1", source_seq: 1, op: "identity_upsert", table: "identity", set: { person_id: "p_jia", 电话: "000000" } })}\n` +
      `${order({ order_id: "ord_id2", source_seq: 2, op: "identity_upsert", table: "identity", set: { person_id: "p_jia", email: "a@example.com" } })}\n`;
    const { store, files: port } = await createWriterStore(files, base);
    const identityTable = `${ROOT}/tables/GBOT多维表格-下属飞书身份映射-工程.json`;
    const before = await port.read(identityTable);
    await store.tickBackground();
    const rows = await receipts(port);
    expect(rows.filter((r) => r.status === "invalid" && String(r.order_id).startsWith("ord_id")).length).toBe(2);
    await expect(port.read(`${ROOT}/identity.json`)).rejects.toBeTruthy();
    expect(await port.read(identityTable)).toBe(before);
  });

  it("未接手写入时，load / inspect / reload 均不写文件", async () => {
    const initial = bcFiles();
    const before = await hashTree(memoryFiles(initial), `${ROOT}/`);
    const { store, files: port } = await createMemoryStore(initial, { ...base, source: "readonly" });
    expect(store.leaseState().writer).toBe(false);
    expect(await hashTree(port, `${ROOT}/`)).toEqual(before);
    store.inspectData();
    await store.reload();
    expect(await hashTree(port, `${ROOT}/`)).toEqual(before);
  });

  it("归档先复制核对再移走，不碰 actions，今天的文件不动", async () => {
    const files = orderFiles();
    const oldOrder = `${ROOT}/orders/gbot/2025-12-01.jsonl`;
    const oldReceipt = `${ROOT}/orders-receipts/2025-12-01.jsonl`;
    const oldAction = `${ROOT}/actions/2025-12-01.jsonl`;
    const todayOrder = `${ROOT}/orders/gbot/2026-01-05.jsonl`;
    files[oldOrder] = `${order({ order_id: "ord_old" })}\n`;
    files[oldReceipt] = `${JSON.stringify({ schema: "bigcase-order-receipt/v1", order_id: "ord_old", status: "applied" })}\n`;
    files[oldAction] = `${JSON.stringify({ seq: 1, type: "create" })}\n`;
    files[todayOrder] = `${order({ order_id: "ord_today" })}\n`;
    const { store, files: port } = await createWriterStore(files, base);
    const tick = await store.tickBackground();
    expect(tick.ok).toBe(true);
    if (tick.ok) expect(tick.value.archived.moved).toBeGreaterThanOrEqual(2);
    expect(await port.read(`${ROOT}/archive/orders/gbot/2025-12-01.jsonl`)).toBe(files[oldOrder]);
    expect(await port.read(`${ROOT}/archive/orders-receipts/2025-12-01.jsonl`)).toBe(files[oldReceipt]);
    await expect(port.read(oldOrder)).rejects.toBeTruthy();
    await expect(port.read(oldReceipt)).rejects.toBeTruthy();
    expect(await port.read(oldAction)).toBe(files[oldAction]);
    expect(await port.read(todayOrder)).toBe(files[todayOrder]);
  });

  it("discardPluginQueue 只挪插件文件，GBot 入队的不动", async () => {
    const files = orderFiles();
    files[`${ROOT}/queue/pending/1.json`] = JSON.stringify({ origin: "plugin", note: "retry" });
    files[`${ROOT}/queue/pending/2.json`] = JSON.stringify({ origin: "gbot", note: "from-bot" });
    const { store, files: port } = await createWriterStore(files, base);
    const ok = await store.discardPluginQueue("pending", `${ROOT}/queue/pending/1.json`);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.value.moved.includes("discarded-1.json")).toBe(true);
    await expect(port.read(`${ROOT}/queue/pending/1.json`)).rejects.toBeTruthy();
    const no = await store.discardPluginQueue("pending", `${ROOT}/queue/pending/2.json`);
    expect(no.ok).toBe(false);
    expect(await port.read(`${ROOT}/queue/pending/2.json`)).toContain("gbot");
  });

  it("exportExcel / excelTemplate 在注入加载器后可用", async () => {
    const { store } = await createMemoryStore(orderFiles(), base);
    const out = await store.exportExcel();
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.value.bytes.byteLength).toBeGreaterThan(100);
    const tpl = await store.excelTemplate();
    expect(tpl.ok).toBe(true);
    if (tpl.ok) expect(tpl.value.filename).toContain("17列");
    const preview = await store.previewImport(writeXlsx([{ name: "事项", rows: [[...COLS_17]] }]));
    expect(preview.ok).toBe(true);
  });
});
