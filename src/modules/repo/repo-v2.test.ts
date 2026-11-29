// repo × safe-write v2：readSeq 口径、{code} 转码、journal_failed 透传、v2 不可用
import { describe, expect, it } from "vitest";
import { createRepo, readSeqOf, toRepoCode, ROOTS, FILES } from "./contract";
import { memoryFiles, memorySafeWriteV2 } from "../safe-write/testing";
import { bcFiles } from "../../../tests/fixtures/bc";

const PENDING = `${ROOTS.sandbox}${FILES.pending.relative}`;
const sandboxFiles = () => {
  const init: Record<string, string> = {};
  for (const [p, t] of Object.entries(bcFiles())) init[p.replace(/^99-System\/bigcase\//, ROOTS.sandbox)] = t;
  return init;
};

describe("readSeqOf", () => {
  it("JSON 取顶层 seq；jsonl 取末行 seq", () => {
    expect(readSeqOf("x/trash.json", JSON.stringify({ schema: "bigcase-trash/v1", seq: 4, entries: [] }))).toBe(4);
    expect(readSeqOf("x/actions/2026-01-05.jsonl", '{"seq":1}\n{"seq":2}\n')).toBe(2);
  });
  it("反例：坏 JSON、seq 非正整数、空 jsonl → null", () => {
    expect(readSeqOf("x/a.json", "{坏")).toBeNull();
    expect(readSeqOf("x/a.json", JSON.stringify({ seq: 0 }))).toBeNull();
    expect(readSeqOf("x/a.jsonl", "")).toBeNull();
  });
});

describe("toRepoCode", () => {
  it("已知 {code} 原样；未知码、Error、字符串 → io_failed", () => {
    expect(toRepoCode({ code: "seq_conflict" })).toBe("seq_conflict");
    expect(toRepoCode({ code: "sandbox_exists", message: "x" })).toBe("sandbox_exists");
    expect(toRepoCode({ code: "rename_failed" })).toBe("io_failed");
    expect(toRepoCode(new Error("boom"))).toBe("io_failed");
    expect(toRepoCode("boom")).toBe("io_failed");
  });
});

describe("repo.commit × v2", () => {
  it("日志追加失败 → ok:true 且 warnings 含 journal_failed，表已写", async () => {
    const files = memoryFiles(sandboxFiles());
    const repo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: memorySafeWriteV2(files, { readSeq: readSeqOf, faults: { journal: true } }) });
    const r = await repo.commit((locked) => ({ ok: true, value: { actionId: "a1", journal: { day: "2026-01-05", line: '{"seq":1}\n' },
      entries: [{ key: "pending", expectSeq: locked.seq.pending ?? null, text: JSON.stringify({ ...JSON.parse(locked.files.pending!.text!), seq: 4 }) }] } }));
    expect(r.ok && r.warnings?.map((w) => w.code)).toEqual(["journal_failed"]);
    expect(JSON.parse(await files.read(PENDING)).seq).toBe(4);
  });
  it("反例：v2 抛 {code:'rename_failed'} → io_failed，不 reject", async () => {
    const files = memoryFiles(sandboxFiles());
    const repo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: memorySafeWriteV2(files, { readSeq: readSeqOf, faults: { batch: "rename_failed" } }) });
    const r = await repo.commit((locked) => ({ ok: true, value: { actionId: "a2", journal: { day: "2026-01-05", line: "{}\n" },
      entries: [{ key: "pending", expectSeq: locked.seq.pending ?? null, text: locked.files.pending!.text! }] } }));
    expect(r.ok ? "ok" : r.code).toBe("io_failed");
  });
  it("反例：safeWrite=null（正式 v2 未到）→ safe_write_unavailable", async () => {
    const repo = createRepo({ files: memoryFiles(sandboxFiles()), root: ROOTS.sandbox, writable: true, safeWrite: null });
    const r = await repo.commit(() => ({ ok: true, value: { actionId: "a3", journal: { day: "2026-01-05", line: "{}\n" }, entries: [] } }));
    expect(r.ok ? "ok" : r.code).toBe("safe_write_unavailable");
  });
});
