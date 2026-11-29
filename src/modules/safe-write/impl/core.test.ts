import { describe, expect, it } from "vitest";
import {
  SafeWriteError,
  commitBatch,
  createJournal,
  isMissing,
  listPaths,
  readOnly,
  readText,
  claimDirectoryLock,
  withLockFile,
  writeAtomic,
  recoverBatches,
} from "./index";
import { FIXED_DATE, corruptReadback, failRenameTo, memoryFiles, withoutRename } from "./fixtures";

describe("writeAtomic", () => {
  it("成功写入并保留备份", async () => {
    const files = memoryFiles({ "a.md": "old" });
    const res = await writeAtomic(files, "a.md", "new");
    expect(res.seq).toBe(1);
    expect(await files.read("a.md")).toBe("new");
    expect(await files.read("a.md.bak-1")).toBe("old");
  });

  it("rename 到正式路径失败时回滚原文", async () => {
    const base = memoryFiles({ "a.md": "old" });
    const files = failRenameTo(base, "a.md");
    await expect(writeAtomic(files, "a.md", "new")).rejects.toMatchObject({ code: "rename_failed" });
    expect(await base.read("a.md")).toBe("old");
  });

  it("缺少 rename 抛 missing_rename 且不写正式文件", async () => {
    const base = memoryFiles({ "a.md": "old" });
    const files = withoutRename(base);
    await expect(writeAtomic(files, "a.md", "new")).rejects.toMatchObject({ code: "missing_rename" });
    expect(await base.read("a.md")).toBe("old");
  });

  it("回读不一致时回滚原文", async () => {
    const base = memoryFiles({ "a.md": "old" });
    const files = corruptReadback(base, "a.md");
    await expect(writeAtomic(files, "a.md", "new")).rejects.toMatchObject({ code: "readback_mismatch" });
    expect(await base.read("a.md")).toBe("old");
  });

  it("备份超过 keepBackups 时最旧备份进回收站", async () => {
    const files = memoryFiles({ "a.md": "v0" });
    await writeAtomic(files, "a.md", "v1", { seq: 1, keepBackups: 2 });
    await writeAtomic(files, "a.md", "v2", { seq: 2, keepBackups: 2 });
    await writeAtomic(files, "a.md", "v3", { seq: 3, keepBackups: 2 });
    const snap = files.snapshot();
    expect(snap.has("a.md.bak-1")).toBe(false);
    expect(snap.has("_trash/a.md.bak-1")).toBe(true);
    expect(snap.has("a.md.bak-2")).toBe(true);
    expect(snap.has("a.md.bak-3")).toBe(true);
  });
});

describe("commitBatch", () => {
  it("两项都成功", async () => {
    const files = memoryFiles({ "a.md": "a0", "b.md": "b0" });
    const res = await commitBatch(files, [
      { path: "a.md", data: "a1" },
      { path: "b.md", data: "b1" },
    ]);
    expect(res.seq).toBe(1);
    expect(await files.read("a.md")).toBe("a1");
    expect(await files.read("b.md")).toBe("b1");
  });

  it("第二项失败时第一项回滚", async () => {
    const base = memoryFiles({ "trash.json": "t0", "table.md": "m0" });
    const files = failRenameTo(base, "table.md");
    await expect(
      commitBatch(files, [
        { path: "trash.json", data: "t1" },
        { path: "table.md", data: "m1" },
      ]),
    ).rejects.toMatchObject({ code: "batch_failed" });
    expect(await base.read("trash.json")).toBe("t0");
    expect(await base.read("table.md")).toBe("m0");
  });

  it("keepBackups=0 提交后清理备份，重新打开保留提交结果", async () => {
    const files = memoryFiles({ "a.md": "a0", "b.md": "b0" });
    await commitBatch(files, [
      { path: "a.md", data: "a1" }, { path: "b.md", data: "b1" },
    ], { keepBackups: 0 });
    expect(files.snapshot().has("a.md.bak-1")).toBe(false);
    expect(files.snapshot().has("b.md.bak-1")).toBe(false);
    expect((await recoverBatches(files, "_sw")).recovered).toEqual([]);
    expect(await files.read("a.md")).toBe("a1");
    expect(await files.read("b.md")).toBe("b1");
  });

  it("清单提交失败后立即恢复原文件，重新打开也不产生半批数据", async () => {
    const base = memoryFiles({ "original.md": "original" });
    const files = {
      ...base,
      async rename(from: string, to: string) {
        if (to.endsWith(".done.json")) throw new Error("seal failed");
        await base.rename!(from, to);
      },
    };
    await expect(commitBatch(files, [
      { path: "original.md", data: "changed" }, { path: "new.md", data: "new" },
    ], { keepBackups: 0 })).rejects.toMatchObject({ code: "batch_failed" });
    expect(await base.read("original.md")).toBe("original");
    expect(base.snapshot().has("new.md")).toBe(false);
    expect(base.snapshot().has("_sw/.sw-batch-1.rolledback.json")).toBe(true);
    await commitBatch(base, [{ path: "new.md", data: "retried" }], { seq: 2, keepBackups: 0 });
    expect((await recoverBatches(base, "_sw")).recovered).toEqual([]);
    expect(await base.read("original.md")).toBe("original");
    expect(await base.read("new.md")).toBe("retried");
  });
});

describe("journal", () => {
  it("追加两行后读取两行", async () => {
    const files = memoryFiles();
    const journal = createJournal(files, { dir: "logs" });
    await journal.append(FIXED_DATE, { a: 1 });
    await journal.append(FIXED_DATE, { b: 2 });
    const rows = await journal.read(FIXED_DATE);
    expect(rows).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it("只读端口下 read 不写", async () => {
    const base = memoryFiles({ "logs/2026-01-05.jsonl": "{\"a\":1}\n" });
    const files = readOnly(base);
    const journal = createJournal(files, { dir: "logs" });
    const rows = await journal.read(FIXED_DATE);
    expect(rows).toEqual([{ a: 1 }]);
    expect(base.writeCount()).toBe(0);
  });
});

describe("readOnly", () => {
  it("write 抛错", async () => {
    const files = readOnly(memoryFiles());
    await expect(files.write("x", "y")).rejects.toBeInstanceOf(SafeWriteError);
  });

  it("read 正常", async () => {
    const files = readOnly(memoryFiles({ "x": "y" }));
    expect(await readText(files, "x")).toBe("y");
    expect(await listPaths(files, "")).toEqual(["x"]);
  });
});

describe("isMissing", () => {
  it("识别 ENOENT 和 Obsidian 文件不存在错误", () => {
    expect(isMissing(new Error("ENOENT: x"))).toBe(true);
    expect(isMissing({ code: "ENOENT" })).toBe(true);
    expect(isMissing(new Error("File not found: x"))).toBe(true);
  });

  it("其他错误返回 false", () => {
    expect(isMissing(new Error("EEXIST: x"))).toBe(false);
  });
});

describe("withLockFile", () => {
  it("正常执行并释放", async () => {
    let released = false;
    const files = memoryFiles();
    files.claimExclusive = async () => ({
      release: async () => {
        released = true;
      },
    });
    const out = await withLockFile(files, "lock", async () => 42);
    expect(out).toBe(42);
    expect(released).toBe(true);
  });

  it("缺少 claimExclusive 抛错", async () => {
    const files = memoryFiles();
    await expect(withLockFile(files, "lock", async () => 1)).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("claimDirectoryLock", () => {
  it("成功拿到锁并释放", async () => {
    let released = false;
    const files = memoryFiles();
    files.claimExclusive = async () => ({
      release: async () => {
        released = true;
      },
    });
    const handle = await claimDirectoryLock(files, "dir");
    await handle.release();
    expect(released).toBe(true);
  });

  it("缺少 claimExclusive 抛错", async () => {
    const files = memoryFiles();
    await expect(claimDirectoryLock(files, "dir")).rejects.toMatchObject({ code: "invalid" });
  });
});

function journalDirFiles(files: ReturnType<typeof memoryFiles>, dir: string): string[] {
  const prefix = dir.endsWith("/") ? dir : `${dir}/`;
  return [...files.snapshot().keys()]
    .filter((k) => k.startsWith(prefix))
    .map((k) => k.slice(prefix.length))
    .sort();
}

describe("journal 追加不产生备份残留", () => {
  it("无 append 端口：追加 3 次后目录只有 1 个当天 jsonl", async () => {
    const files = memoryFiles();
    const journal = createJournal(files, { dir: "logs" });
    await journal.append(FIXED_DATE, { n: 1 });
    await journal.append(FIXED_DATE, { n: 2 });
    await journal.append(FIXED_DATE, { n: 3 });
    expect(journalDirFiles(files, "logs")).toEqual([`${FIXED_DATE}.jsonl`]);
    expect(await journal.read(FIXED_DATE)).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });

  it("有 append 端口：追加 3 次后目录只有 1 个当天 jsonl", async () => {
    const files = memoryFiles({}, { withAppend: true });
    const journal = createJournal(files, { dir: "logs" });
    await journal.append(FIXED_DATE, { n: 1 });
    await journal.append(FIXED_DATE, { n: 2 });
    await journal.append(FIXED_DATE, { n: 3 });
    expect(journalDirFiles(files, "logs")).toEqual([`${FIXED_DATE}.jsonl`]);
    expect(await journal.read(FIXED_DATE)).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });
});

describe("writeAtomic keepBackups=0", () => {
  it("成功后目录无 .bak，_trash 里有一份原文", async () => {
    const files = memoryFiles({ "a.txt": "old" });
    const res = await writeAtomic(files, "a.txt", "new", { keepBackups: 0 });
    expect(res.warnings).toEqual([]);
    expect(await files.read("a.txt")).toBe("new");
    const keys = [...files.snapshot().keys()].sort();
    expect(keys.filter((k) => k === "a.txt" || k.startsWith("a.txt.bak-"))).toEqual(["a.txt"]);
    const trash = keys.filter((k) => k.startsWith("_trash/"));
    expect(trash).toHaveLength(1);
    expect(await files.read(trash[0]!)).toBe("old");
  });
});

describe("writeAtomic 轮转失败警告", () => {
  it("bak 改名进回收站失败时主写成功且 warnings 含 backup_failed", async () => {
    const base = memoryFiles({ "a.md": "v0" });
    const trashDir = "_trash";
    const files = {
      ...base,
      async rename(fromPath: string, toPath: string): Promise<void> {
        if (/\.bak-\d+$/.test(fromPath) && toPath.startsWith(`${trashDir}/`)) {
          throw new Error("trash rename blocked");
        }
        return base.rename!(fromPath, toPath);
      },
    };
    await writeAtomic(files, "a.md", "v1", { seq: 1, keepBackups: 1, trashDir });
    const res = await writeAtomic(files, "a.md", "v2", { seq: 2, keepBackups: 1, trashDir });
    expect(await files.read("a.md")).toBe("v2");
    expect(res.warnings.some((w) => w.code === "backup_failed")).toBe(true);
  });
});

describe("commitBatch 崩溃恢复", () => {
  it("同名文件按预先记录的回收路径移出，重启后各归原位", async () => {
    const base = memoryFiles({ "one/a.md": "one", "two/a.md": "two", "_trash/a.md": "kept" });
    await expect(commitBatch(base, [
      { path: "one/a.md", remove: true }, { path: "two/a.md", remove: true },
    ], {
      keepBackups: 0, onBeforeManifestDone: () => { throw new Error("simulated crash"); },
    })).rejects.toThrow("simulated crash");
    expect(await base.read("_trash/1-a.md")).toBe("one");
    expect(await base.read("_trash/2-a.md")).toBe("two");
    await recoverBatches(base, "_sw");
    expect(await base.read("one/a.md")).toBe("one");
    expect(await base.read("two/a.md")).toBe("two");
    expect(await base.read("_trash/a.md")).toBe("kept");
  });

  it.each([0, 5])("第1项提交后、第2项前崩溃，恢复两文件原文 (keepBackups=%i)", async (keepBackups) => {
    const files = memoryFiles({ "a.md": "a0", "b.md": "b0" });
    await expect(
      commitBatch(
        files,
        [
          { path: "a.md", data: "a1" },
          { path: "b.md", data: "b1" },
        ],
        {
          seq: 1,
          manifestDir: "_sw",
          keepBackups,
          onAfterItem: (index) => {
            if (index === 0) throw new Error("simulated crash after item 0");
          },
        },
      ),
    ).rejects.toBeTruthy();
    expect(await files.read("a.md")).toBe("a1");
    expect(await files.read("b.md")).toBe("b0");
    expect(files.snapshot().has("_sw/.sw-batch-1.json")).toBe(true);

    const recovered = await recoverBatches(files, "_sw");
    expect(recovered.recovered).toContain(1);
    expect(await files.read("a.md")).toBe("a0");
    expect(await files.read("b.md")).toBe("b0");
    expect(files.snapshot().has("_sw/.sw-batch-1.rolledback.json")).toBe(true);
    expect(files.snapshot().has("_sw/.sw-batch-1.json")).toBe(false);
  });

  it.each([0, 5])("全部写入后、清单完成前崩溃，重新打开整批回滚 (keepBackups=%i)", async (keepBackups) => {
    const files = memoryFiles({ "a.md": "a0", "b.md": "b0" });
    await expect(
      commitBatch(
        files,
        [
          { path: "a.md", data: "a1" },
          { path: "b.md", data: "b1" },
        ],
        {
          seq: 2,
          manifestDir: "_sw",
          keepBackups,
          onBeforeManifestDone: () => {
            throw new Error("simulated crash before done");
          },
        },
      ),
    ).rejects.toBeTruthy();
    expect(await files.read("a.md")).toBe("a1");
    expect(await files.read("b.md")).toBe("b1");
    expect(files.snapshot().has("_sw/.sw-batch-2.json")).toBe(true);
    expect(files.snapshot().has("_sw/.sw-batch-2.done.json")).toBe(false);

    await recoverBatches(files, "_sw");
    expect(await files.read("a.md")).toBe("a0");
    expect(await files.read("b.md")).toBe("b0");
    expect(files.snapshot().has("_sw/.sw-batch-2.rolledback.json")).toBe(true);
  });

  it("对已恢复批次再 recoverBatches 幂等", async () => {
    const files = memoryFiles({ "a.md": "a0", "b.md": "b0" });
    await expect(
      commitBatch(
        files,
        [
          { path: "a.md", data: "a1" },
          { path: "b.md", data: "b1" },
        ],
        {
          seq: 3,
          manifestDir: "_sw",
          onBeforeManifestDone: () => {
            throw new Error("simulated crash before done");
          },
        },
      ),
    ).rejects.toBeTruthy();
    await recoverBatches(files, "_sw");
    expect(await files.read("a.md")).toBe("a0");
    const second = await recoverBatches(files, "_sw");
    expect(second.recovered).toEqual([]);
    expect(await files.read("a.md")).toBe("a0");
    expect(await files.read("b.md")).toBe("b0");
    expect(files.snapshot().has("_sw/.sw-batch-3.rolledback.json")).toBe(true);
  });
});

describe("writeAtomic keepBackups=0（b 方案）", () => {
  it("rename(tmp→正式) 失败时原文完好", async () => {
    const files = failRenameTo(memoryFiles({ "a.txt": "old" }), "a.txt");
    await expect(writeAtomic(files, "a.txt", "new", { keepBackups: 0 })).rejects.toMatchObject({
      code: "rename_failed",
    });
    expect(await files.read("a.txt")).toBe("old");
  });
});
