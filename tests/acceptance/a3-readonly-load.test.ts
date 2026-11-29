// 验收 §5.2-3：读一次数据，BC/ 下一个文件都不变（哈希前后比对）；只读 FilePort 下完整 load 一次写都不发生
import { describe, expect, it } from "vitest";
import { createStore } from "../../src/modules/store/contract";
import { createRepo, ROOTS } from "../../src/modules/repo/contract";
import { createTimezone } from "../../src/modules/timezone/contract";
import { memoryFiles, readOnlyFiles, hashTree } from "../../src/modules/safe-write/testing";
import { bcFiles, NOW_ISO, MINE, ROOT } from "../fixtures/bc";
import { OLD_PLUGIN_ID } from "../../src/modules/write-guard/contract";
import { boot } from "./helpers";

const clock = () => createTimezone({ now: () => new Date(NOW_ISO), deviceTimeZone: "America/Sao_Paulo" });

describe("A3 读取绝对只读", () => {
  it("store：创建、reload、各视图 query 前后 BC/ 哈希一致", async () => {
    const { store, files } = await boot();
    const before = await hashTree(files, ROOT);
    await store.reload();
    store.query({ view: "flow", primary: null, priority: false, who: "all", status: "all" });
    store.query({ view: "trash" });
    store.query({ view: "options" });
    expect(await hashTree(files, ROOT)).toEqual(before);
  });
  it("store：注入只读 FilePort 也能完整读出，写调用次数为 0", async () => {
    const ro = readOnlyFiles(memoryFiles(bcFiles()));
    const store = await createStore({ files: ro, vaultName: "TestVault", deviceId: "dev-test", clock: clock(), mine: MINE });
    expect(store.source().reason).toBeUndefined();
    await store.reload();
    expect(store.query({ view: "flow", primary: null, priority: false, who: "all", status: "open" }).rows.length).toBeGreaterThan(0);
    expect(ro.writes).toEqual([]);
  });
  it("repo.load：缺文件、坏 JSON 只报 warnings，不补文件、不修复", async () => {
    const init = bcFiles();
    delete init[`${ROOT}/day-marks.json`];
    init[`${ROOT}/case-order.json`] = "{坏";
    const ro = readOnlyFiles(memoryFiles(init));
    const repo = createRepo({ files: ro, root: ROOTS.readonly, writable: false, safeWrite: null });
    const r = await repo.load();
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.warnings).toContainEqual({ code: "missing_file", key: "dayMarks" });
      expect(r.value.warnings).toContainEqual({ code: "parse_failed", key: "caseOrder" });
    }
    expect(ro.writes).toEqual([]);
  });
  it("反例：旧插件仍启用 → old_plugin_active，文件不变", async () => { // 审合时改（A）：守卫顺序见 05
    const { store, files } = await boot("readonly", { ".obsidian/community-plugins.json": JSON.stringify([OLD_PLUGIN_ID]) });
    const before = await hashTree(files, ROOT);
    const res = await store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: store.query({ view: "options" }).revision });
    expect(res.ok ? "ok" : res.error.code).toBe("old_plugin_active");
    expect(await hashTree(files, ROOT)).toEqual(before);
  });
});

it("反例：正式数据源、旧插件停用且无写租约 → not_writer，文件不变", async () => {
  const init = bcFiles();
  const ps = `${ROOT}/plugin-status.json`;
  init[ps] = JSON.stringify({ ...JSON.parse(init[ps] ?? "{}"), heartbeat_at: "2026-01-05T14:00:00.000Z" });
  init[".obsidian/community-plugins.json"] = JSON.stringify([]);
  const files = memoryFiles(init);
  const store = await createStore({ files, vaultName: "TestVault", deviceId: "dev-test", clock: clock(), mine: MINE });
  const before = await hashTree(files, ROOT);
  const res = await store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: store.query({ view: "options" }).revision });
  expect(res.ok ? "ok" : res.error.code).toBe("not_writer");
  expect(await hashTree(files, ROOT)).toEqual(before);
});
