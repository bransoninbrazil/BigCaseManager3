import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
it("safe-write 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

import { memoryFiles, memorySafeWriteV2, hashTree } from "./testing";

const seqJson = (seq: number) => JSON.stringify({ seq, records: [] });
const J = { path: "s/actions/2026-01-05.jsonl", line: '{"seq":1}\n' };

it("batch 两个文件其中一个 expectSeq 不符 → 抛普通对象 seq_conflict，两个文件都不变", async () => {
  const files = memoryFiles({ "s/a.json": seqJson(1), "s/b.json": seqJson(5) });
  const sw = memorySafeWriteV2(files);
  const err = await sw.transaction("s", (tx) => tx.batch([
    { path: "s/a.json", expectSeq: 1, text: seqJson(2) },
    { path: "s/b.json", expectSeq: 4, text: seqJson(6) },
  ], J)).catch((e: unknown) => e);
  expect((err as { code?: string }).code).toBe("seq_conflict");
  expect(err instanceof Error).toBe(false);
  expect(await files.read("s/a.json")).toBe(seqJson(1));
  expect(await files.read("s/b.json")).toBe(seqJson(5));
});

it("batch 两个文件都符合 → 都变新文本，journal 多一行", async () => {
  const files = memoryFiles({ "s/a.json": seqJson(1), "s/b.json": seqJson(2) });
  const sw = memorySafeWriteV2(files);
  const out = await sw.transaction("s", (tx) => tx.batch([
    { path: "s/a.json", expectSeq: 1, text: seqJson(2) },
    { path: "s/b.json", expectSeq: 2, text: seqJson(3) },
  ], J));
  expect(out).toEqual({ warnings: [] });
  expect(await files.read("s/a.json")).toBe(seqJson(2));
  expect(await files.read("s/b.json")).toBe(seqJson(3));
  expect(await files.read(J.path)).toBe(J.line);
});

it("同一 lockKey 并发 transaction，第二个立刻 seq_conflict", async () => {
  const files = memoryFiles({ "s/a.json": seqJson(1) });
  const sw = memorySafeWriteV2(files);
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const first = sw.transaction("s", async (tx) => { await gate; return tx.batch([{ path: "s/a.json", expectSeq: 1, text: seqJson(2) }], J); });
  const err = await sw.transaction("s", (tx) => tx.batch([{ path: "s/a.json", expectSeq: 1, text: seqJson(2) }], J)).catch((e: unknown) => e);
  expect((err as { code?: string }).code).toBe("seq_conflict");
  expect(err instanceof Error).toBe(false);
  release();
  await first;
});

it("copyTreeExclusive：复制数等于源文件数、源 hash 不变；已存在 rebuild=false → sandbox_exists；rebuild=true → 归档旧内容", async () => {
  const files = memoryFiles({ "src/a.json": "A", "src/b.json": "B" });
  const sw = memorySafeWriteV2(files);
  const before = await hashTree(files, "src");
  const n = await sw.transaction("t", (tx) => tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "_trash/dst-1" }));
  expect(n).toBe(2);
  expect(await hashTree(files, "src")).toEqual(before);
  const err = await sw.transaction("t", (tx) => tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "_trash/dst-1" })).catch((e: unknown) => e);
  expect((err as { code?: string }).code).toBe("sandbox_exists");
  await files.write("dst/a.json", "OLD");
  const n2 = await sw.transaction("t", (tx) => tx.copyTreeExclusive("src", "dst", { rebuild: true, archiveTo: "_trash/dst-2" }));
  expect(n2).toBe(2);
  expect(await files.read("_trash/dst-2/a.json")).toBe("OLD");
  expect(await files.read("dst/a.json")).toBe("A");
});

// 审合时改（A）：替身预检与管理员 impl 一致
it("反例：文件已存在（seq 读不出）而 expectSeq=null → seq_conflict，文件不变", async () => {
  const files = memoryFiles({ "s/a.json": "{坏" });
  const sw = memorySafeWriteV2(files);
  const err = await sw.transaction("s", (tx) => tx.batch([{ path: "s/a.json", expectSeq: null, text: seqJson(1) }], J)).catch((e: unknown) => e);
  expect((err as { code?: string }).code).toBe("seq_conflict");
  expect(await files.read("s/a.json")).toBe("{坏");
});

// 审合时改（A）：memoryFiles.list 按 Obsidian DataAdapter.list 口径
it("memoryFiles.list：只列直接子项（文件+子目录），库相对完整路径、无尾斜杠；缺目录 []", async () => {
  const files = memoryFiles({ "r/a.json": "A", "r/sub/b.json": "B", "r/sub/deep/c.json": "C" });
  expect((await files.list("r")).sort()).toEqual(["r/a.json", "r/sub"]);
  expect((await files.list("r/")).sort()).toEqual(["r/a.json", "r/sub"]);
  expect(await files.list("r/sub")).toEqual(expect.arrayContaining(["r/sub/b.json", "r/sub/deep"]));
  expect(await files.list("nope")).toEqual([]);
});
