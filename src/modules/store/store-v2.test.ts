// Store × safe-write v2: lease-aware recovery, warning propagation and transaction failures.
import { describe, expect, it, vi } from "vitest";
import { createSafeWriteV2, type RecoverBatches, type SafeWriteV2 } from "../safe-write/contract";
import { createMemoryStore, createWriterStore } from "./testing";
import { FILES, ROOTS, OFFICIAL_DIRS, readSeqOf } from "../repo/contract";
import { OLD_PLUGIN_ID } from "../write-guard/contract";
import { bcFiles, NOW_ISO, MINE, SANDBOX } from "../../../tests/fixtures/bc";

const sandboxed = () => {
  const init = bcFiles();
  for (const [p, t] of Object.entries(bcFiles())) init[p.replace(/^99-System\/bigcase\//, `${SANDBOX}/`)] = t;
  return init;
};
const base = { vaultName: "Example", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: MINE };
const complete = (store: Awaited<ReturnType<typeof createMemoryStore>>["store"]) =>
  store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: store.query({ view: "options" }).revision });

function officialFiles(writer?: string): Record<string, string> {
  const files: Record<string, string> = { ...bcFiles(), ".obsidian/community-plugins.json": "[]" };
  if (writer) {
    const path = ROOTS.readonly + FILES.pluginStatus.relative;
    files[path] = JSON.stringify({ ...JSON.parse(files[path]!), writer_device: writer, lease_expires_at: "2026-01-05T15:10:00.000Z" });
  }
  return files;
}

async function writeInSandbox(wrap: (inner: SafeWriteV2) => SafeWriteV2) {
  let inject = false;
  const { store } = await createMemoryStore(bcFiles(), { ...base, wrapSafeWrite: (inner) => ({
    version: 2,
    transaction: (key, run) => (inject ? wrap(inner) : inner).transaction(key, run),
  }) });
  expect((await store.createSandbox()).ok).toBe(true);
  inject = true;
  return complete(store);
}

describe("store 启动恢复", () => {
  it("旧 sandbox 设置迁移到正式根：已有本机租约时恢复正式清单", async () => {
    const recover = vi.fn<RecoverBatches>(async () => ({ recovered: [7], skipped: [] }));
    const { store, files } = await createMemoryStore(officialFiles(base.deviceId), { ...base, source: "sandbox", recover });
    expect(recover).toHaveBeenCalledTimes(1);
    expect(recover).toHaveBeenCalledWith(files, OFFICIAL_DIRS.manifestDir, OFFICIAL_DIRS);
    expect(store.source()).toMatchObject({ kind: "official-rw", writable: true });
  });

  it.each([
    { writer: "other-device", plugins: "[]", code: "lease_conflict" },
    { writer: base.deviceId, plugins: JSON.stringify([OLD_PLUGIN_ID]), code: "old_plugin_active" },
  ])("旧 readonly 设置：$code 时启动、切源和申请都不执行回滚", async ({ writer, plugins, code }) => {
    const recover = vi.fn<RecoverBatches>(async () => ({ recovered: [], skipped: [] }));
    const files = officialFiles(writer);
    files[".obsidian/community-plugins.json"] = plugins;
    const { store } = await createMemoryStore(files, { ...base, source: "readonly", recover });
    expect((await store.setSource("official-rw")).ok).toBe(true);
    expect(await store.claimWriter()).toMatchObject({ ok: false, error: { code } });
    expect(recover).not.toHaveBeenCalled();
  });

  it("未认领的读者保留待恢复的数据，认领后恢复并重读，回收文件留在插件目录", async () => {
    const pending = ROOTS.readonly + FILES.pending.relative;
    const init = officialFiles();
    const original = init[pending]!;
    const backup = pending + ".bak";
    init[backup] = original;
    init[pending] = JSON.stringify({ seq: 2, records: [] });
    const manifest = OFFICIAL_DIRS.manifestDir + "/.sw-batch-7";
    init[manifest + ".json"] = JSON.stringify({ seq: 7, items: [{ kind: "put", status: "committed", path: pending, hadOriginal: true, bak: backup }] });
    const { store, files } = await createMemoryStore(init, { ...base, source: "readonly" });
    expect(store.source().writable).toBe(false);
    expect(await files.read(pending)).toBe(init[pending]);
    expect(await files.read(manifest + ".json")).toBe(init[manifest + ".json"]);
    expect((await store.claimWriter()).ok).toBe(true);
    expect(await files.read(pending)).toBe(original);
    expect(await files.read(manifest + ".rolledback.json")).toBe(init[manifest + ".json"]);
    expect(await files.list("_trash")).toEqual([]);
    expect((await complete(store)).ok).toBe(true);
  });

  it("有写事务正在进行时保留待处理清单，锁释放后重新申请成功", async () => {
    const { store, files } = await createMemoryStore(officialFiles(), base);
    const manifest = OFFICIAL_DIRS.manifestDir + "/.sw-batch-81";
    const pending = JSON.stringify({ seq: 81, items: [] });
    const writer = createSafeWriteV2(files, { readSeq: readSeqOf, ...OFFICIAL_DIRS });
    await writer.transaction(ROOTS.readonly, async () => {
      await files.write(manifest + ".json", pending);
      expect(await store.claimWriter()).toMatchObject({ ok: false, error: { code: "seq_conflict" } });
      expect(await files.read(manifest + ".json")).toBe(pending);
    });
    expect((await store.claimWriter()).ok).toBe(true);
    expect(await files.read(manifest + ".rolledback.json")).toBe(pending);
  });

  it("回滚恢复了其他设备的有效租约时重新检查归属", async () => {
    const path = ROOTS.readonly + FILES.pluginStatus.relative;
    const init = officialFiles();
    const backup = path + ".bak";
    init[backup] = officialFiles("other-device")[path]!;
    init[OFFICIAL_DIRS.manifestDir + "/.sw-batch-9.json"] = JSON.stringify({
      seq: 9, items: [{ kind: "put", status: "committed", path, hadOriginal: true, bak: backup }],
    });
    const { store, files } = await createMemoryStore(init, base);
    expect(await store.claimWriter()).toMatchObject({ ok: false, error: { code: "lease_conflict" } });
    expect(await files.read(path)).toBe(init[backup]);
    expect(store.source().writable).toBe(false);
  });

  it("回滚失败时保持只读，重新申请时再试", async () => {
    const recover = vi.fn<RecoverBatches>()
      .mockRejectedValueOnce({ code: "rollback_failed" })
      .mockResolvedValue({ recovered: [], skipped: [] });
    const { store } = await createMemoryStore(officialFiles(base.deviceId), { ...base, recover });
    expect(store.source()).toMatchObject({ writable: false, reason: "io_failed" });
    expect(await complete(store)).toMatchObject({ ok: false, error: { code: "io_failed" } });
    expect((await store.claimWriter()).ok).toBe(true);
    expect(store.source().writable).toBe(true);
    expect(store.source().reason).toBeUndefined();
  });
});

describe("store × v2 结果", () => {
  it("日志追加失败 → apply ok:true，warnings=[{code:'journal_failed'}]，已有字段不变", async () => {
    const wrap = (inner: SafeWriteV2): SafeWriteV2 => ({ version: 2, transaction: (k, run) => inner.transaction(k, (tx) => run({ ...tx,
      batch: async (e, j) => { const out = await tx.batch(e, j); return { warnings: [...out.warnings, { code: "journal_failed" }] }; } })) });
    const r = await writeInSandbox(wrap);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.warnings).toEqual([{ code: "journal_failed" }]);
      expect(typeof r.revision).toBe("number");
      expect(r.changed).toContain("pending");
    }
  });
  it("正常写入：warnings 缺省或为空", async () => {
    const { store } = await createWriterStore(bcFiles(), base);
    const r = await complete(store);
    expect(r.ok && (r.warnings ?? [])).toEqual([]);
  });
  it.each([
    [{ code: "seq_conflict" }, "seq_conflict"],
    [{ code: "rename_failed", message: "x" }, "io_failed"],
    [new Error("disk gone"), "io_failed"],
  ])("反例：v2 抛 %o → apply 返回 %s，不 reject", async (thrown, code) => {
    const wrap = (_inner: SafeWriteV2): SafeWriteV2 => ({ version: 2, transaction: async () => { throw thrown; } });
    const r = await writeInSandbox(wrap);
    expect(r.ok ? "ok" : r.error.code).toBe(code);
  });
  it("反例：createSandbox 时 v2 抛 {code:'sandbox_exists'} → 结果 sandbox_exists，不 reject", async () => {
    const { store } = await createMemoryStore(sandboxed(), { ...base, source: "sandbox" });
    const r = await store.createSandbox();
    expect(r.ok ? "ok" : r.error.code).toBe("sandbox_exists");
  });
});
