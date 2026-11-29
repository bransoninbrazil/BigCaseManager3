// safe-write v2 契约（对齐管理员 staging 版）：工厂、{code} 对象、journal_failed 警告、readSeq 调用口径
import { describe, expect, it, vi } from "vitest";
import { createSafeWriteV2, isSafeWriteFault, recoverBatches, SAFE_WRITE_MANIFEST_DIR } from "./contract";
import { memoryFiles, memorySafeWriteV2 } from "./testing";

const J = { path: "s/actions/2026-01-05.jsonl", line: '{"seq":1}\n' };
const seqJson = (seq: number) => JSON.stringify({ seq, records: [] });

describe("safe-write v2 契约", () => {
  it("正式 v2 已合入：createSafeWriteV2(files,{readSeq}) 返回实例（不再返回 null）", () => {
    const sw = createSafeWriteV2(memoryFiles(), { readSeq: () => 1 });
    expect(sw.version).toBe(2);
    expect(typeof sw.transaction).toBe("function");
  });
  it("recoverBatches：没有清单 → 空结果；清单目录常量是沙盒相对的 _sw", async () => {
    expect(SAFE_WRITE_MANIFEST_DIR).toBe("_sw");
    expect(await recoverBatches(memoryFiles(), `99-System/bigcase-bcm2-sandbox/${SAFE_WRITE_MANIFEST_DIR}`)).toEqual({ recovered: [], skipped: [] });
  });
  it("替身 batch 返回 { warnings: [] }，文件与日志都写上", async () => {
    const files = memoryFiles({ "s/a.json": seqJson(1) });
    const sw = memorySafeWriteV2(files);
    const out = await sw.transaction("s", (tx) => tx.batch([{ path: "s/a.json", expectSeq: 1, text: seqJson(2) }], J));
    expect(out).toEqual({ warnings: [] });
    expect(await files.read(J.path)).toBe(J.line);
  });
  it("日志追加失败：数据已写、不抛，给 journal_failed", async () => {
    const files = memoryFiles({ "s/a.json": seqJson(1) });
    const sw = memorySafeWriteV2(files, { faults: { journal: true } });
    const out = await sw.transaction("s", (tx) => tx.batch([{ path: "s/a.json", expectSeq: 1, text: seqJson(2) }], J));
    expect(out.warnings.map((w) => w.code)).toEqual(["journal_failed"]);
    expect(JSON.parse(await files.read("s/a.json")).seq).toBe(2);
  });
  it("文件不存在时不调 readSeq，当前 seq 当 null；expectSeq=null 才能新建", async () => {
    const readSeq = vi.fn(() => 1);
    const sw = memorySafeWriteV2(memoryFiles(), { readSeq });
    await sw.transaction("s", (tx) => tx.batch([{ path: "s/new.json", expectSeq: null, text: seqJson(1) }], J));
    expect(readSeq).not.toHaveBeenCalled();
  });
  it("反例：seq 不符抛 {code:'seq_conflict'} 普通对象（不是 Error）", async () => {
    const sw = memorySafeWriteV2(memoryFiles({ "s/a.json": seqJson(3) }));
    const err = await sw.transaction("s", (tx) => tx.batch([{ path: "s/a.json", expectSeq: 1, text: seqJson(2) }], J)).catch((e: unknown) => e);
    expect(isSafeWriteFault(err) && err.code).toBe("seq_conflict");
    expect(err instanceof Error).toBe(false);
  });
  it("反例：copyTree 目标已存在且未 rebuild → {code:'sandbox_exists'}", async () => {
    const sw = memorySafeWriteV2(memoryFiles({ "src/a.json": "{}", "dst/x.json": "{}" }));
    const err = await sw.transaction("t", (tx) => tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "_trash/dst-1" })).catch((e: unknown) => e);
    expect(isSafeWriteFault(err) && err.code).toBe("sandbox_exists");
  });
});

describe("safe-write v2 目录选项（c79278a 起支持）", () => {
  it("传 manifestDir/lockDir/trashDir 后，清单、锁、回收站都落在沙盒下，库根不出现 _sw/", async () => {
    const SB = "99-System/bigcase-bcm2-sandbox";
    const files = memoryFiles({ [`${SB}/a.json`]: seqJson(1) });
    const sw = createSafeWriteV2(files, {
      readSeq: (_p, t) => (JSON.parse(t) as { seq?: number }).seq ?? null,
      manifestDir: `${SB}/_sw`, lockDir: `${SB}/_sw/locks`, trashDir: `${SB}/_trash`,
    });
    await sw.transaction("sb", (tx) => tx.batch([{ path: `${SB}/a.json`, expectSeq: 1, text: seqJson(2) }], { path: `${SB}/actions/2026-01-05.jsonl`, line: '{"seq":1}\n' }));
    const inSandbox = await files.list(`${SB}/_sw`); // 原写 list("")：memoryFiles 会拼成 "/" 前缀、恒为空，是测试自身的错，已改
    const rootLevel = (await Promise.all(["_sw", "_trash"].map((d) => files.list(d)))).flat();
    expect(rootLevel).toEqual([]);
    expect(inSandbox.some((p) => p.startsWith(`${SB}/_sw/`))).toBe(true);
  });
});
