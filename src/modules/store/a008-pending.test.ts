// a-008 补：后台结果进 StoreEvent / lastBackgroundResult、startBackground 首轮、
// 待写入列表与按 id 丢弃、手机 apply 写排单。只用占位名。
import { describe, expect, it } from "vitest";
import type { StoreEvent } from "./contract";
import { createMemoryStore, createWriterStore } from "./testing";
import { bcFiles, MINE, NOW_ISO, ROOT } from "../../../tests/fixtures/bc";
import { ROOTS } from "../repo/contract";

const base = { vaultName: "TestVault", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: [...MINE, "负责人甲"], source: "official-rw" as const };

const createInput = {
  kind: "临时追加" as const, short: "占位", work: "手机新建事项", caseId: null,
  primary: "工作", secondary: "乙公司", owners: ["负责人甲"], helpers: [],
  due: "2026-02-01T00:00:00.000+08:00", target: null, rhythm: null, status: "未开始" as const, note: "", urgent: false,
};

describe("a008 后台结果与待写入", () => {
  it("tickBackground 在 reason:background 的 StoreEvent 上带 result，且 lastBackgroundResult 可回读", async () => {
    const files = bcFiles();
    const { store } = await createWriterStore(files, base);
    const events: StoreEvent[] = [];
    const unsub = store.subscribe((e) => events.push(e));
    const tick = await store.tickBackground();
    unsub();
    expect(tick.ok).toBe(true);
    const bg = events.filter((e) => e.reason === "background");
    expect(bg.length).toBeGreaterThanOrEqual(1);
    expect(bg[bg.length - 1]?.result).toEqual(tick.ok ? tick.value : undefined);
    expect(store.lastBackgroundResult()).toEqual(tick.ok ? tick.value : undefined);
  });

  it("startBackground 默认立刻跑一轮；runFirst:false 不跑", async () => {
    const files = bcFiles();
    files[`${ROOT}/orders/gbot/2026-01-05.jsonl`] = `${JSON.stringify({
      schema: "bigcase-order/v1", order_id: "ord_first", source: "gbot", source_seq: 1,
      created_at: "2026-01-05T22:00:00.000+08:00", author: "机器人甲", op: "create",
      table: "未完事项管理清单",
      set: { 任务属性: "临时追加", 标题: "占位-首轮", 简称: "占位", 具体工作: "首轮事项", 一级标签: "工作", 二级标签: "乙公司", 负责人: [MINE[0]], 计划完成时间: "2026-02-01T00:00:00.000+08:00" },
    })}\n`;

    const first = await createWriterStore(files, base);
    const got = new Promise<StoreEvent>((resolve) => {
      first.store.subscribe((e) => { if (e.reason === "background") resolve(e); });
    });
    first.store.startBackground();
    const ev = await got;
    first.store.stopBackground();
    expect(ev.result?.orders.applied).toBeGreaterThanOrEqual(1);
    expect(first.store.lastBackgroundResult()?.orders.applied).toBeGreaterThanOrEqual(1);

    const files2 = bcFiles();
    files2[`${ROOT}/orders/gbot/2026-01-05.jsonl`] = files[`${ROOT}/orders/gbot/2026-01-05.jsonl`]!;
    const second = await createWriterStore(files2, base);
    second.store.startBackground({ runFirst: false });
    await new Promise((r) => setTimeout(r, 30));
    expect(second.store.lastBackgroundResult()).toBeNull();
    second.store.stopBackground();
  });

  it("pendingWrites 列出插件队列且摘要不含路径，并可按 id 丢弃；GBot 的不能丢", async () => {
    const files = bcFiles();
    files[`${ROOT}/queue/pending/1.json`] = JSON.stringify({ origin: "plugin", note: "重试这条修改", op: "update" });
    files[`${ROOT}/queue/pending/2.json`] = JSON.stringify({ origin: "gbot", note: "机器人来的" });
    const { store, files: port } = await createWriterStore(files, base);
    const all = await store.pendingWrites();
    expect(all.count).toBe(2);
    const plugin = await store.pendingWrites({ source: "plugin" });
    expect(plugin.count).toBe(1);
    expect(plugin.items[0]?.summary).toBe("重试这条修改");
    expect(plugin.items[0]?.summary.includes("/")).toBe(false);
    expect(plugin.items[0]?.file).toContain("queue/pending/1.json");
    const byId = await store.discardPluginQueue(plugin.items[0]!.id);
    expect(byId.ok).toBe(true);
    await expect(port.read(`${ROOT}/queue/pending/1.json`)).rejects.toBeTruthy();
    const gbot = await store.pendingWrites({ source: "gbot" });
    expect(gbot.count).toBe(1);
    const no = await store.discardPluginQueue(gbot.items[0]!.id);
    expect(no.ok).toBe(false);
    expect(await port.read(`${ROOT}/queue/pending/2.json`)).toContain("gbot");
  });

  it("手机 isMobile 时新建写成正式源排单，pendingWrites(source:mobile) 可列出", async () => {
    const files = bcFiles();
    const { store, files: port } = await createMemoryStore(files, { ...base, isMobile: true });
    const op = { kind: "item.create" as const, expectRevision: store.query({ view: "options" }).revision, input: createInput };
    await port.write(".obsidian/community-plugins.json", '["bigcase-manager-three","bigcase-manager-3"]');
    expect(await store.apply(op)).toMatchObject({ ok: false, error: { code: "old_plugin_active" } });
    await port.write(".obsidian/community-plugins.json", '["bigcase-manager-three"]');
    const applied = await store.apply(op);
    expect(applied.ok).toBe(true);
    if (applied.ok) expect(applied.queued).toBe(true);
    const official = `${ROOTS.readonly.replace(/\/$/, "")}/orders/mobile/dev-test-2026-01-05.jsonl`;
    const text = await port.read(official);
    expect(text).toContain("手机新建事项");
    expect(text).toContain("\"source\":\"mobile\"");
    const pending = await store.pendingWrites({ source: "mobile" });
    expect(pending.count).toBe(1);
    expect(pending.items[0]?.source).toBe("mobile");
    expect(pending.items[0]?.summary).toContain("手机新建事项");
    expect(pending.items[0]?.summary.includes("/")).toBe(false);
    expect(pending.items[0]?.id.startsWith("mobile:")).toBe(true);
  });
});
