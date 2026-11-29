import { describe, expect, it } from "vitest";
import { memorySafeWriteV2 } from "./index";
import type { FilePort, MemorySafeWriteStep } from "./index";
import { memoryFiles } from "./fixtures";

const SB = "99-System/bigcase-bcm2-sandbox";
const MAIN = `${SB}/items.json`;
const TRASH_ITEM = `${SB}/_trash/items/0001.json`;
const JOURNAL = { path: `${SB}/_sw/journal/2026-11-15.jsonl`, line: '{"seq":2}\n' };
const dirs = { manifestDir: `${SB}/_sw`, lockDir: `${SB}/_sw/locks`, trashDir: `${SB}/_trash` };

const v = (seq: number, body = "x") => JSON.stringify({ seq, body });

function setup() {
  const files = memoryFiles({ [MAIN]: v(1, "old") });
  return files;
}

function leftovers(files: ReturnType<typeof memoryFiles>): string[] {
  return [...files.snapshot().keys()].filter((k) => /\.tmp-\d+$/.test(k));
}

describe("memorySafeWriteV2 替身与真实写入一致", () => {
  it("单条写入顺序：tmp → 旧改 bak → 新改名到位 → 回读", async () => {
    const base = setup();
    const log: string[] = [];
    const spy: FilePort = {
      ...base,
      write: async (p, d) => { if (p.startsWith(`${MAIN}.`)) log.push(`write ${p.slice(MAIN.length)}`); return base.write(p, d); },
      rename: async (a, b) => {
        if (a.startsWith(MAIN) && b.startsWith(MAIN)) log.push(`rename ${a.slice(MAIN.length) || "·"}→${b.slice(MAIN.length) || "·"}`);
        return base.rename!(a, b);
      },
      read: async (p) => { if (p === MAIN) log.push("read ·"); return base.read(p); },
    };
    const sw = memorySafeWriteV2(spy, { ...dirs });
    await sw.transaction("t", (tx) => tx.batch([{ path: MAIN, expectSeq: 1, text: v(2) }], JOURNAL));
    const n = log.map((l) => l.replace(/-\d+/g, "-N"));
    const iTmp = n.indexOf("write .tmp-N");
    const iBak = n.indexOf("rename ·→.bak-N");
    const iPut = n.indexOf("rename .tmp-N→·");
    const iBack = n.lastIndexOf("read ·");
    expect(iTmp).toBeGreaterThanOrEqual(0);
    expect(iTmp < iBak && iBak < iPut && iPut < iBack).toBe(true);
    expect(await base.read(MAIN)).toBe(v(2));
  });

  const steps: MemorySafeWriteStep[] = ["tmp", "backup", "rename", "readback"];
  for (const step of steps) {
    it(`回收站写入失败（${step}）→ 主表不变、整批回滚`, async () => {
      const files = memoryFiles({ [MAIN]: v(1, "old"), [TRASH_ITEM]: v(1, "t-old") });
      const sw = memorySafeWriteV2(files, { ...dirs, faults: { fail: { path: TRASH_ITEM, step } } });
      await expect(
        sw.transaction("t", (tx) =>
          tx.batch(
            [
              { path: MAIN, expectSeq: 1, text: v(2, "new") },
              { path: TRASH_ITEM, expectSeq: 1, text: v(2, "t-new") },
            ],
            JOURNAL,
          ),
        ),
      ).rejects.toMatchObject({ code: "io_failed" });
      expect(await files.read(MAIN)).toBe(v(1, "old"));
      expect(await files.read(TRASH_ITEM)).toBe(v(1, "t-old"));
      expect(leftovers(files)).toEqual([]);
      expect(files.snapshot().has(JOURNAL.path)).toBe(false);
    });
  }

  it("回收站新文件写入失败 → 主表不变，回收站文件不残留", async () => {
    const files = setup();
    const sw = memorySafeWriteV2(files, { ...dirs, faults: { fail: { path: `${SB}/_trash/items/`, step: "tmp" } } });
    await expect(
      sw.transaction("t", (tx) =>
        tx.batch(
          [
            { path: MAIN, expectSeq: 1, text: v(2, "new") },
            { path: TRASH_ITEM, expectSeq: null, text: v(1, "t") },
          ],
          JOURNAL,
        ),
      ),
    ).rejects.toMatchObject({ code: "io_failed" });
    expect(await files.read(MAIN)).toBe(v(1, "old"));
    expect(files.snapshot().has(TRASH_ITEM)).toBe(false);
  });

  it("所有写入留在沙盒内", async () => {
    const files = setup();
    const sw = memorySafeWriteV2(files, { ...dirs });
    await sw.transaction("t", (tx) => tx.batch([{ path: MAIN, expectSeq: 1, text: v(2) }], JOURNAL));
    expect([...files.snapshot().keys()].filter((k) => !k.startsWith(`${SB}/`))).toEqual([]);
  });

  it("journal 故障：数据照写，返回 journal_failed 警告", async () => {
    const files = memoryFiles({ [MAIN]: v(1) }, { withAppend: true });
    const sw = memorySafeWriteV2(files, { ...dirs, faults: { journal: true } });
    const r = await sw.transaction("t", (tx) => tx.batch([{ path: MAIN, expectSeq: 1, text: v(2) }], JOURNAL));
    expect(r.warnings.map((w) => w.code)).toEqual(["journal_failed"]);
    expect(await files.read(MAIN)).toBe(v(2));
  });

  it("兼容旧故障码：batch / copy 直接抛 {code}", async () => {
    const files = setup();
    const sw = memorySafeWriteV2(files, { faults: { batch: "rename_failed", copy: "io_failed" } });
    await expect(sw.transaction("t", (tx) => tx.batch([{ path: MAIN, expectSeq: 1, text: v(2) }], JOURNAL))).rejects.toEqual({ code: "rename_failed" });
    await expect(sw.transaction("t", (tx) => tx.copyTreeExclusive("a", "b", { rebuild: false, archiveTo: "c" }))).rejects.toEqual({ code: "io_failed" });
    expect(await files.read(MAIN)).toBe(v(1, "old"));
  });
});
