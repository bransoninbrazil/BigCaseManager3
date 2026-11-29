import { describe, expect, it } from "vitest";
import { commitBatch } from "./commit-batch";
import { memoryFiles } from "./fixtures";

describe("commitBatch read errors", () => {
  it.each(["EIO", "EACCES"])("预检读取已有文件返回 %s 时整批不写入", async (code) => {
    const path = "file not found.md";
    const original = { "first.md": "first", [path]: "original" };
    const base = memoryFiles(original);
    const failure = Object.assign(new Error(`${code}: ${path}`), { code });
    let failNextRead = true;
    const files = {
      ...base,
      async read(name: string) {
        if (name === path && failNextRead) {
          failNextRead = false;
          throw failure;
        }
        return base.read(name);
      },
      async rename(from: string, to: string) {
        if (base.snapshot().has(to)) await base.remove!(to);
        await base.rename!(from, to);
      },
    };
    await expect(commitBatch(files, [
      { path: "first.md", data: "new first" }, { path, data: "new data" },
    ])).rejects.toBe(failure);
    expect(base.writeCount()).toBe(0);
    expect(Object.fromEntries(base.snapshot())).toEqual(original);
  });
});
