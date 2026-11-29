import { describe, expect, it } from "vitest";
import { commitBatch, createSafeWriteV2, recoverBatches } from "./index";
import type { ReadSeq } from "./index";
import { memoryFiles, withoutRename } from "./fixtures";

function lastLineSeq(text: string): number | null {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) return null;
  try {
    const obj = JSON.parse(lines[lines.length - 1] as string) as unknown;
    if (obj && typeof obj === "object" && "seq" in obj) {
      const v = (obj as { seq: unknown }).seq;
      return typeof v === "number" ? v : null;
    }
    return null;
  } catch {
    return null;
  }
}

function jsonSeq(text: string): number | null {
  try {
    const obj = JSON.parse(text) as unknown;
    if (obj && typeof obj === "object" && "seq" in obj) {
      const v = (obj as { seq: unknown }).seq;
      return typeof v === "number" ? v : null;
    }
    return null;
  } catch {
    return null;
  }
}

const testReadSeq: ReadSeq = (path, text) =>
  path.endsWith(".jsonl") ? lastLineSeq(text) : jsonSeq(text);

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("createSafeWriteV2 transaction", () => {
  it("正常执行并透传返回值，锁释放后可再次进入", async () => {
    const files = memoryFiles();
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const r1 = await sw.transaction("k1", async () => 42);
    expect(r1).toBe(42);
    const r2 = await sw.transaction("k1", async () => "ok");
    expect(r2).toBe("ok");
  });

  it("锁被占用时立即冲突，不等待", async () => {
    const files = memoryFiles();
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const gate = deferred<void>();
    const acquired = deferred<void>();
    const first = sw.transaction("same", async () => {
      acquired.resolve();
      await gate.promise;
      return "first";
    });
    await acquired.promise;
    const start = Date.now();
    await expect(sw.transaction("same", async () => "second")).rejects.toMatchObject({
      code: "seq_conflict",
    });
    expect(Date.now() - start).toBeLessThan(50);
    gate.resolve();
    await expect(first).resolves.toBe("first");
  });
});

describe("createSafeWriteV2 batch", () => {
  it("两个已有文件 seq 匹配则都更新并追加 journal", async () => {
    const files = memoryFiles({
      "a.json": JSON.stringify({ seq: 1, v: "old" }),
      "b.json": JSON.stringify({ seq: 1, v: "old" }),
    });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await sw.transaction("t", async (tx) => {
      await tx.batch(
        [
          { path: "a.json", expectSeq: 1, text: JSON.stringify({ seq: 2, v: "new" }) },
          { path: "b.json", expectSeq: 1, text: JSON.stringify({ seq: 2, v: "new" }) },
        ],
        { path: "journal.jsonl", line: "{\"op\":\"batch\"}" },
      );
    });
    expect(JSON.parse(await files.read("a.json"))).toMatchObject({ seq: 2, v: "new" });
    expect(JSON.parse(await files.read("b.json"))).toMatchObject({ seq: 2, v: "new" });
    const journal = await files.read("journal.jsonl");
    expect(journal).toContain("{\"op\":\"batch\"}");
  });

  it("任一 seq 不符则都不写且不追加 journal", async () => {
    const files = memoryFiles({
      "a.json": JSON.stringify({ seq: 1 }),
      "b.json": JSON.stringify({ seq: 5 }),
    });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await expect(
      sw.transaction("t", async (tx) => {
        await tx.batch(
          [
            { path: "a.json", expectSeq: 1, text: JSON.stringify({ seq: 2 }) },
            { path: "b.json", expectSeq: 1, text: JSON.stringify({ seq: 2 }) },
          ],
          { path: "journal.jsonl", line: "x" },
        );
      }),
    ).rejects.toMatchObject({ code: "seq_conflict" });
    expect(JSON.parse(await files.read("a.json"))).toMatchObject({ seq: 1 });
    expect(JSON.parse(await files.read("b.json"))).toMatchObject({ seq: 5 });
    await expect(files.read("journal.jsonl")).rejects.toBeTruthy();
  });

  it("文件不存在且 expectSeq 非 null 则冲突且不创建", async () => {
    const files = memoryFiles();
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await expect(
      sw.transaction("t", async (tx) => {
        await tx.batch(
          [{ path: "new.json", expectSeq: 1, text: JSON.stringify({ seq: 2 }) }],
          { path: "journal.jsonl", line: "x" },
        );
      }),
    ).rejects.toMatchObject({ code: "seq_conflict" });
    await expect(files.read("new.json")).rejects.toBeTruthy();
  });

  it("expectSeq 为 null 但文件已存在则冲突且不变", async () => {
    const files = memoryFiles({ "a.json": JSON.stringify({ seq: 1 }) });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await expect(
      sw.transaction("t", async (tx) => {
        await tx.batch(
          [{ path: "a.json", expectSeq: null, text: JSON.stringify({ seq: 9 }) }],
          { path: "journal.jsonl", line: "x" },
        );
      }),
    ).rejects.toMatchObject({ code: "seq_conflict" });
    expect(JSON.parse(await files.read("a.json"))).toMatchObject({ seq: 1 });
  });

  it("expectSeq 为 null 且文件不存在则创建成功", async () => {
    const files = memoryFiles();
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await sw.transaction("t", async (tx) => {
      await tx.batch(
        [{ path: "new.json", expectSeq: null, text: JSON.stringify({ seq: 1 }) }],
        { path: "journal.jsonl", line: "x" },
      );
    });
    expect(JSON.parse(await files.read("new.json"))).toMatchObject({ seq: 1 });
  });

  it("jsonl 用最后一行 seq 预检", async () => {
    const files = memoryFiles({
      "log.jsonl": `${JSON.stringify({ seq: 1 })}\n${JSON.stringify({ seq: 2 })}\n`,
    });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await expect(
      sw.transaction("t", async (tx) => {
        await tx.batch(
          [{ path: "log.jsonl", expectSeq: 1, text: `${JSON.stringify({ seq: 3 })}\n` }],
          { path: "journal.jsonl", line: "x" },
        );
      }),
    ).rejects.toMatchObject({ code: "seq_conflict" });
    await sw.transaction("t", async (tx) => {
      await tx.batch(
        [{ path: "log.jsonl", expectSeq: 2, text: `${JSON.stringify({ seq: 3 })}\n` }],
        { path: "journal.jsonl", line: "x" },
      );
    });
    expect(await files.read("log.jsonl")).toContain('"seq":3');
  });
});

describe("createSafeWriteV2 copyTreeExclusive", () => {
  it("复制源文件到目标并返回文件数，源不变", async () => {
    const files = memoryFiles({
      "src/a.txt": "A",
      "src/b.txt": "B",
    });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const n = await sw.transaction("t", async (tx) =>
      tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "arch" }),
    );
    expect(n).toBe(2);
    expect(await files.read("src/a.txt")).toBe("A");
    expect(await files.read("dst/a.txt")).toBe("A");
    expect(await files.read("dst/b.txt")).toBe("B");
  });

  it("目标已存在且 rebuild=false 抛 sandbox_exists", async () => {
    const files = memoryFiles({
      "src/a.txt": "A",
      "dst/old.txt": "OLD",
    });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await expect(
      sw.transaction("t", async (tx) =>
        tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "arch" }),
      ),
    ).rejects.toMatchObject({ code: "sandbox_exists" });
    expect(await files.read("src/a.txt")).toBe("A");
    expect(await files.read("dst/old.txt")).toBe("OLD");
  });

  it("rebuild=true 时旧目标归档，新源写入目标", async () => {
    const files = memoryFiles({
      "src/a.txt": "NEW",
      "dst/old.txt": "OLD",
    });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await sw.transaction("t", async (tx) =>
      tx.copyTreeExclusive("src", "dst", { rebuild: true, archiveTo: "arch" }),
    );
    expect(await files.read("arch/old.txt")).toBe("OLD");
    expect(await files.read("dst/a.txt")).toBe("NEW");
  });
});

describe("createSafeWriteV2 缺少 rename", () => {
  it("仍返回实例但 transaction 抛 safe_write_unavailable", async () => {
    const files = memoryFiles();
    const noRename = withoutRename(files);
    const sw = createSafeWriteV2(noRename, { readSeq: testReadSeq });
    expect(sw.version).toBe(2);
    await expect(sw.transaction("t", async () => 1)).rejects.toMatchObject({
      code: "safe_write_unavailable",
    });
  });
});

describe("createSafeWriteV2 batch journal 失败", () => {
  it("append 失败时数据已写入、不抛错、warnings 含 journal_failed", async () => {
    const base = memoryFiles({ "a.json": JSON.stringify({ seq: 1, v: "old" }) }, { withAppend: true });
    const files = {
      ...base,
      async append(): Promise<void> {
        throw new Error("append blocked");
      },
    };
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const result = await sw.transaction("t", async (tx) =>
      tx.batch(
        [{ path: "a.json", expectSeq: 1, text: JSON.stringify({ seq: 2, v: "new" }) }],
        { path: "journal.jsonl", line: "x" },
      ),
    );
    expect(JSON.parse(await files.read("a.json"))).toMatchObject({ seq: 2, v: "new" });
    await expect(files.read("journal.jsonl")).rejects.toBeTruthy();
    expect(result.warnings.some((w) => w.code === "journal_failed")).toBe(true);
  });
});

describe("目录选项（沙盒）", () => {
  const SB = "99-System/bigcase-bcm2-sandbox";
  const dirs = { manifestDir: `${SB}/_sw`, lockDir: `${SB}/_sw/locks`, trashDir: `${SB}/_trash` };

  it("传入 manifestDir/lockDir/trashDir 后所有写入都落在沙盒内", async () => {
    const files = memoryFiles({ [`${SB}/tables/a.json`]: JSON.stringify({ seq: 1, rows: [] }) });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq, ...dirs });
    for (let i = 1; i <= 7; i += 1) {
      await sw.transaction("tables", async (tx) => {
        await tx.batch(
          [{ path: `${SB}/tables/a.json`, expectSeq: i, text: JSON.stringify({ seq: i + 1, rows: [] }) }],
          { path: `${SB}/actions/2026-01-05.jsonl`, line: JSON.stringify({ seq: i + 1 }) },
        );
      });
    }
    const keys = [...files.snapshot().keys()];
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((k) => !k.startsWith(`${SB}/`))).toEqual([]);
    expect(keys.some((k) => k.startsWith(`${SB}/_sw/.sw-batch-`))).toBe(true);
    expect(keys.some((k) => k.startsWith(`${SB}/_trash/`))).toBe(true);
  });

  it("recoverBatches 的 manifestDir/trashDir 选项生效且不写到沙盒外", async () => {
    const a = `${SB}/a.md`;
    const b = `${SB}/b.md`;
    const files = memoryFiles({ [a]: "a0", [b]: "b0" });
    await expect(
      commitBatch(files, [{ path: a, data: "a1" }, { path: b, data: "b1" }], {
        seq: 1,
        manifestDir: dirs.manifestDir,
        trashDir: dirs.trashDir,
        onAfterItem: (index) => {
          if (index === 0) throw new Error("simulated crash");
        },
      }),
    ).rejects.toBeTruthy();
    const r = await recoverBatches(files, "_sw", dirs);
    expect(r.recovered).toContain(1);
    expect(await files.read(a)).toBe("a0");
    expect(await files.read(b)).toBe("b0");
    expect([...files.snapshot().keys()].filter((k) => !k.startsWith(`${SB}/`))).toEqual([]);
  });

  it("不传目录选项时保持默认 _sw / _trash", async () => {
    const files = memoryFiles({ "t.json": JSON.stringify({ seq: 1 }) });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await sw.transaction("k", async (tx) => {
      await tx.batch([{ path: "t.json", expectSeq: 1, text: JSON.stringify({ seq: 2 }) }], {
        path: "actions/d.jsonl",
        line: "{\"seq\":2}",
      });
    });
    const keys = [...files.snapshot().keys()];
    expect(keys.some((k) => k.startsWith("_sw/.sw-batch-"))).toBe(true);
    expect(keys.some((k) => k.startsWith("_trash/"))).toBe(true);
  });
});

describe("copyTreeExclusive 兼容 list 两种口径（A 报 bug 复现）", () => {
  const childNames = (files: ReturnType<typeof memoryFiles>) => ({
    ...files,
    // 旧口径：list 只返回子名
    list: async (folder: string) => (await files.list(folder)).map((p) => p.slice(p.lastIndexOf("/") + 1)),
  });

  it("① 嵌套目录按完整路径口径复制 2 个文件", async () => {
    const files = memoryFiles({ "src/a.json": "A", "src/sub/b.json": "B" });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const n = await sw.transaction("t", async (tx) =>
      tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "arch" }),
    );
    expect(n).toBe(2);
    expect(await files.read("dst/a.json")).toBe("A");
    expect(await files.read("dst/sub/b.json")).toBe("B");
  });

  it("② rebuild=true 归档旧目标并写入新内容", async () => {
    const files = memoryFiles({ "src/a.json": "NEW", "dst/a.json": "OLD" });
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const n = await sw.transaction("t", async (tx) =>
      tx.copyTreeExclusive("src", "dst", { rebuild: true, archiveTo: "arch" }),
    );
    expect(n).toBe(1);
    expect(await files.read("dst/a.json")).toBe("NEW");
    expect(await files.read("arch/a.json")).toBe("OLD");
  });

  it("子名口径同样可用", async () => {
    const base = memoryFiles({ "src/a.json": "A", "src/sub/b.json": "B" });
    const files = childNames(base);
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    const n = await sw.transaction("t", async (tx) =>
      tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "arch" }),
    );
    expect(n).toBe(2);
    expect(await base.read("dst/sub/b.json")).toBe("B");
  });

  it("源目录存在但遍历到 0 个文件抛 io_failed", async () => {
    const base = memoryFiles({ "src/a.json": "A" });
    const files = { ...base, read: async (p: string) => { if (p.startsWith("src/")) throw new Error("boom"); return base.read(p); } };
    const sw = createSafeWriteV2(files, { readSeq: testReadSeq });
    await expect(
      sw.transaction("t", async (tx) =>
        tx.copyTreeExclusive("src", "dst", { rebuild: false, archiveTo: "arch" }),
      ),
    ).rejects.toMatchObject({ code: "io_failed" });
  });
});
