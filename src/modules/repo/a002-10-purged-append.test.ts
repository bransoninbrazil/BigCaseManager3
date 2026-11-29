// a-002-10 repo：Batch.appends（彻底删除归档）——作为同一 tx.batch 的普通 entry，整批回滚；归档写不进去就不删。
import { describe, expect, it } from "vitest";
import type { Batch } from "./contract";
import { purgedPathOf, ROOTS } from "./contract";
import { world } from "../../../tests/a002/helpers";
import { SANDBOX, SANDBOX_HOME } from "../../../tests/fixtures/bc";

const PURGED = `${SANDBOX_HOME}/_trash/bigcase-purged-20260105.jsonl`;
const TRASH = `${SANDBOX}/trash.json`;
const emptyTrash = (seq: number) => JSON.stringify({ schema: "bigcase-trash/v1", seq, entries: [] }, null, 2);
const batch = (expectSeq: number | null, rows: Record<string, unknown>[], target = "purged"): Batch => ({
  actionId: "act-t", entries: [{ key: "trash", expectSeq, text: emptyTrash((expectSeq ?? 0) + 1) }],
  journal: { day: "2026-01-05", line: JSON.stringify({ seq: 2, action_id: "act-t", type: "delete" }) },
  appends: [{ target: target as "purged", day: "20260105", rows }],
});
const exists = async (files: { list(f: string): Promise<string[]> }, path: string) => (await files.list(path.slice(0, path.lastIndexOf("/")))).includes(path);
const lines = (text: string) => text.split("\n").filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as Record<string, unknown>);

describe("a-002-10 purgedPathOf + Batch.appends", () => {
  it("purgedPathOf：沙盒 → <沙盒根>/_trash/；正式 → 库根 _trash/", () => {
    expect(purgedPathOf(ROOTS.sandbox, "20260105")).toBe(PURGED);
    expect(purgedPathOf(ROOTS.readonly, "20260105")).toBe("_trash/bigcase-purged-20260105.jsonl");
  });
  it("新文件：与 trash.json 同批写出，每行补 seq 从 1 起", async () => {
    const { repo, files } = await world();
    const res = await repo.commit(() => ({ ok: true, value: batch(1, [{ trashId: "trash_old_1", entry: { a: 1 } }, { trashId: "t2", entry: {} }]) }));
    expect(res.ok).toBe(true);
    expect(lines(await files.read(PURGED))).toEqual([{ seq: 1, trashId: "trash_old_1", entry: { a: 1 } }, { seq: 2, trashId: "t2", entry: {} }]);
    expect(JSON.parse(await files.read(TRASH)).entries).toEqual([]);
  });
  it("已有文件：保留原内容，新行接在末尾，seq 续上", async () => {
    const { repo, files } = await world();
    await repo.commit(() => ({ ok: true, value: batch(1, [{ trashId: "a" }]) }));
    await repo.commit(() => ({ ok: true, value: batch(2, [{ trashId: "b" }]) }));
    expect(lines(await files.read(PURGED)).map((l) => [l["seq"], l["trashId"]])).toEqual([[1, "a"], [2, "b"]]);
  });
  it("同批其它 entry seq 冲突 → 整批不写：归档文件不生成、trash.json 不变", async () => {
    const { repo, files } = await world();
    const before = await files.read(TRASH);
    const res = await repo.commit(() => ({ ok: true, value: batch(9, [{ trashId: "x" }]) }));
    expect(res).toEqual({ ok: false, code: "seq_conflict" });
    expect(await exists(files, PURGED)).toBe(false);
    expect(await files.read(TRASH)).toBe(before);
  });
  it("未知 target → io_failed，不写任何文件", async () => {
    const { repo, files } = await world();
    const res = await repo.commit(() => ({ ok: true, value: batch(1, [{ trashId: "x" }], "elsewhere") }));
    expect(res).toEqual({ ok: false, code: "io_failed" });
    expect(await exists(files, PURGED)).toBe(false);
  });
  it("当天旧文件末行读不出 seq（旧插件写的）→ 写到 -2 文件，旧文件不动（A 默认 9）", async () => {
    const legacy = `${JSON.stringify({ trashId: "old" })}\n`;
    const { repo, files } = await world((f) => { f[PURGED] = legacy; });
    const res = await repo.commit(() => ({ ok: true, value: batch(1, [{ trashId: "x" }]) }));
    expect(res.ok).toBe(true);
    expect(await files.read(PURGED)).toBe(legacy);
    expect(lines(await files.read(PURGED.replace(".jsonl", "-2.jsonl")))).toEqual([{ seq: 1, trashId: "x" }]);
  });
});
