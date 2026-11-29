import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
it("repo 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

import { ROOTS } from "./contract";
import { createRepo } from "./impl/create-repo";
import { FILES } from "./impl/files";
import { readSeqOf } from "./impl/read-seq";
import { createSafeWriteV2 } from "../safe-write/contract";
import type { FilePort } from "../safe-write/contract";
import { bcFiles, ROOT } from "../../../tests/fixtures/bc";
import { memoryFiles, readOnlyFiles, hashTree, walkFiles } from "../safe-write/testing";
import { createTimezone } from "../timezone/contract";
import { SANDBOX_DIRS } from "./contract";

it("load 只读：ok、writes 为空、seq 正确", async () => {
  const files = readOnlyFiles(memoryFiles(bcFiles()));
  const repo = createRepo({ files, root: ROOTS.readonly, writable: false, safeWrite: null });
  const result = await repo.load();
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.seq.pending).toBe(3);
  expect(result.value.seq.trash).toBe(1);
  expect(files.writes).toEqual([]);
});

it("load 缺文件与坏 JSON 产生 warnings 且不写", async () => {
  const base = bcFiles();
  delete base[`${ROOT}/day-marks.json`];
  base[`${ROOT}/case-order.json`] = "{坏";
  const files = readOnlyFiles(memoryFiles(base));
  const repo = createRepo({ files, root: ROOTS.readonly, writable: false, safeWrite: null });
  const result = await repo.load();
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.warnings).toContainEqual({ code: "missing_file", key: "dayMarks" });
  expect(result.value.warnings).toContainEqual({ code: "parse_failed", key: "caseOrder" });
  expect(files.writes).toEqual([]);
});

it("commit 只读源早退", async () => {
  const files = readOnlyFiles(memoryFiles(bcFiles()));
  const repo = createRepo({ files, root: ROOTS.readonly, writable: false, safeWrite: null });
  const result = await repo.commit(() => { throw new Error("不应调用 build"); });
  expect(result).toEqual({ ok: false, code: "read_only_source" });
  expect(files.writes).toEqual([]);
});

it("commit 无 safe-write 早退", async () => {
  const files = memoryFiles(bcFiles());
  const repo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: null }); // 审合时改（A）：只允许沙盒根写
  const result = await repo.commit(() => { throw new Error("不应调用 build"); });
  expect(result).toEqual({ ok: false, code: "safe_write_unavailable" });
});

// 审合 19:17：沙盒根内分层——数据 <沙盒根>/data/，锁/清单 <沙盒根>/_sw(/locks)，回收 <沙盒根>/_trash；全部写入都在沙盒根内。
function makeWritableRepo(files: FilePort) {
  const sw = createSafeWriteV2(files, { readSeq: readSeqOf, ...SANDBOX_DIRS });
  return createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: sw,
    clock: createTimezone({ now: () => new Date("2026-01-05T16:30:45Z") }),
  });
}
function sandboxFixture(): Record<string, string> {
  return Object.fromEntries(Object.entries(bcFiles()).map(([p, t]) => [p.replace(ROOTS.readonly, ROOTS.sandbox), t]));
}

function bumpSeqText(text: string): string {
  const parsed = JSON.parse(text) as Record<string, unknown>;
  const seq = typeof parsed.seq === "number" ? parsed.seq : 0;
  return JSON.stringify({ ...parsed, seq: seq + 1 });
}

it("commit expectSeq 不符返回 seq_conflict 且两文件不写盘", async () => {
  const files = memoryFiles(sandboxFixture());
  const repo = makeWritableRepo(files);
  const pendingPath = `${ROOTS.sandbox}${FILES.pending.relative}`;
  const trashPath = `${ROOTS.sandbox}${FILES.trash.relative}`;
  const pendingBefore = await files.read(pendingPath);
  const trashBefore = await files.read(trashPath);
  const result = await repo.commit((locked) => ({
    ok: true,
    value: {
      actionId: "a1",
      entries: [
        { key: "pending", text: bumpSeqText(pendingBefore), expectSeq: (locked.seq.pending ?? 0) + 5 },
        { key: "trash", text: bumpSeqText(trashBefore), expectSeq: locked.seq.trash ?? null },
      ],
      journal: { day: "2026-01-05", line: JSON.stringify({ op: "x" }) + "\n" },
    },
  }));
  expect(result).toEqual({ ok: false, code: "seq_conflict" });
  expect(await files.read(pendingPath)).toBe(pendingBefore);
  expect(await files.read(trashPath)).toBe(trashBefore);
});

it("commit 成功写 pending+trash 并追加 journal", async () => {
  const files = memoryFiles(sandboxFixture());
  const repo = makeWritableRepo(files);
  const pendingPath = `${ROOTS.sandbox}${FILES.pending.relative}`;
  const trashPath = `${ROOTS.sandbox}${FILES.trash.relative}`;
  const journalPath = `${ROOTS.sandbox}actions/2026-01-05.jsonl`;
  const pendingBefore = await files.read(pendingPath);
  const trashBefore = await files.read(trashPath);
  let journalBefore = "";
  try { journalBefore = await files.read(journalPath); } catch { journalBefore = ""; }
  const result = await repo.commit((locked) => ({
    ok: true,
    value: {
      actionId: "a2",
      entries: [
        { key: "pending", text: bumpSeqText(pendingBefore), expectSeq: locked.seq.pending ?? null },
        { key: "trash", text: bumpSeqText(trashBefore), expectSeq: locked.seq.trash ?? null },
      ],
      journal: { day: "2026-01-05", line: JSON.stringify({ op: "commit" }) + "\n" },
    },
  }));
  expect(result.ok).toBe(true);
  const pendingAfter = JSON.parse(await files.read(pendingPath)) as { seq: number };
  const trashAfter = JSON.parse(await files.read(trashPath)) as { seq: number };
  expect(pendingAfter.seq).toBe((JSON.parse(pendingBefore) as { seq: number }).seq + 1);
  expect(trashAfter.seq).toBe((JSON.parse(trashBefore) as { seq: number }).seq + 1);
  const journalAfter = await files.read(journalPath);
  expect(journalAfter.split("\n").filter((l) => l.length > 0).length).toBe(
    journalBefore.split("\n").filter((l) => l.length > 0).length + 1,
  );
});

it("createSandbox 复制、已存在与 rebuild 归档", async () => {
  const files = memoryFiles(bcFiles()) /* 管理员 697dfa7 已修 walkSource：直接跑 Obsidian list 口径 */;
  const repo = makeWritableRepo(files);
  const sourceCount = Object.keys(bcFiles()).length;
  const sourceHash = await hashTree(files, ROOTS.readonly); // 审合时改（A）：源全树不变，不止 pending
  const pendingPath = `${ROOT}/${FILES.pending.relative}`;
  const sourceBefore = await files.read(pendingPath);
  const first = await repo.createSandbox();
  expect(first.ok).toBe(true);
  if (!first.ok) return;
  expect(first.value.copied).toBeGreaterThan(0);
  expect(first.value.copied).toBe(sourceCount);
  expect(await files.read(pendingPath)).toBe(sourceBefore);
  const again = await repo.createSandbox();
  expect(again).toEqual({ ok: false, code: "sandbox_exists" });
  const sandboxFile = `${ROOTS.sandbox.replace(/\/$/, "")}/${FILES.pending.relative}`;
  await files.write(sandboxFile, "旧内容");
  const rebuilt = await repo.createSandbox({ rebuild: true });
  expect(rebuilt.ok).toBe(true);
  if (!rebuilt.ok) return;
  expect(rebuilt.value.archivedRoot).toBe(`${ROOTS.sandboxHome}_trash/data-20260106-003045`); // 审合 19:17；storageIso +08:00 已跨日
  const archived = await files.read(`${(rebuilt.value.archivedRoot ?? "").replace(/\/$/, "")}/${FILES.pending.relative}`);
  expect(archived).toBe("旧内容");
  expect(await files.read(pendingPath)).toBe(sourceBefore);
  expect(await hashTree(files, ROOTS.readonly)).toEqual(sourceHash);
  expect(Object.keys(await hashTree(files, ROOTS.readonly)).some((p) => p.includes("_sw") || p.includes("_trash"))).toBe(false);
});

it("load 读错返回 io_failed", async () => {
  const inner = memoryFiles(bcFiles());
  const dayMarksPath = `${ROOT}/${FILES.dayMarks.relative}`;
  const wrapped: FilePort = {
    ...inner,
    read: async (path) => {
      if (path === dayMarksPath) throw new Error("EACCES: denied");
      return inner.read(path);
    },
  };
  const repo = createRepo({ files: wrapped, root: ROOTS.readonly, writable: false, safeWrite: null });
  const result = await repo.load();
  expect(result).toEqual({ ok: false, code: "io_failed" });
});

it("正式根 writable=false 仍 read_only_source，不调 build", async () => {
  const files = memoryFiles(bcFiles());
  const before = await hashTree(files, ROOTS.readonly);
  const sw = createSafeWriteV2(files, { readSeq: readSeqOf });
  const repo = createRepo({ files, root: ROOTS.readonly, writable: false, safeWrite: sw });
  const r = await repo.commit(() => { throw new Error("不应调用 build"); });
  expect(r).toEqual({ ok: false, code: "read_only_source" });
  expect(await hashTree(files, ROOTS.readonly)).toEqual(before);
});

it("正式根 writable=true（official-rw）会进入 build", async () => {
  const files = memoryFiles(bcFiles());
  const sw = createSafeWriteV2(files, { readSeq: readSeqOf });
  const repo = createRepo({ files, root: ROOTS.readonly, writable: true, safeWrite: sw });
  let called = false;
  const r = await repo.commit(() => {
    called = true;
    return { ok: false, code: "io_failed" };
  });
  expect(called).toBe(true);
  expect(r).toEqual({ ok: false, code: "io_failed" });
});

it("commit 中 safe-write 抛 {code:'sandbox_exists'} → 原样 sandbox_exists，不折成 io_failed", async () => {
  const files = memoryFiles(sandboxFixture());
  const thrower = { version: 2 as const, transaction: async () => { throw { code: "sandbox_exists" }; } };
  const repo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite: thrower });
  const r = await repo.commit(() => { throw new Error("不应调用 build"); });
  expect(r).toEqual({ ok: false, code: "sandbox_exists" });
});

it("load：明确 code=EACCES 即使父目录列不出也 io_failed；code=ENOENT → missing_file", async () => {
  const inner = memoryFiles(bcFiles());
  const dm = `${ROOT}/${FILES.dayMarks.relative}`;
  const mk = (code: string): FilePort => ({ ...inner,
    read: async (p) => { if (p === dm) throw Object.assign(new Error("x"), { code }); return inner.read(p); },
    list: async (f) => (await inner.list(f)).filter((x) => x !== dm),
  });
  const a = await createRepo({ files: mk("EACCES"), root: ROOTS.readonly, writable: false, safeWrite: null }).load();
  expect(a).toEqual({ ok: false, code: "io_failed" });
  const b = await createRepo({ files: mk("ENOENT"), root: ROOTS.readonly, writable: false, safeWrite: null }).load();
  expect(b.ok && b.value.warnings).toContainEqual({ code: "missing_file", key: "dayMarks" });
});

// 审合时改（A）：只写沙盒，journal day 不得作路径穿越
it("commit 拒绝 journal day 穿越路径；load actions 目录 EIO 不吞掉", async () => {
  const files = memoryFiles(sandboxFixture());
  const before = await hashTree(files, ROOTS.sandbox);
  const repo = makeWritableRepo(files);
  const result = await repo.commit(() => ({ ok: true, value: {
    actionId: "guard", entries: [], journal: { day: "../../escape", line: "x\n" },
  } }));
  expect(result).toEqual({ ok: false, code: "io_failed" });
  expect(await hashTree(files, ROOTS.sandbox)).toEqual(before);
  const wrapped: FilePort = { ...files, list: async (folder) => {
    if (folder === `${ROOTS.sandbox}actions/`) throw { code: "EIO" };
    return files.list(folder);
  } };
  expect(await createRepo({ files: wrapped, root: ROOTS.sandbox, writable: false, safeWrite: null }).load()).toEqual({ ok: false, code: "io_failed" });
});

/** 记录所有写类调用的目标路径。 */
function recordWrites(inner: FilePort): FilePort & { touched: string[] } {
  const touched: string[] = [];
  const rec = <A extends unknown[]>(name: string, fn: ((...a: A) => Promise<void>) | undefined, pick: (...a: A) => string[]) =>
    fn === undefined ? undefined : async (...a: A) => { touched.push(...pick(...a).map((p) => `${name}:${p}`)); return fn(...a); };
  return { ...inner, touched,
    write: rec("write", inner.write.bind(inner), (p: string, _d: string) => [p])!,
    mkdir: rec("mkdir", inner.mkdir.bind(inner), (p: string) => [p])!,
    append: rec("append", inner.append?.bind(inner), (p: string, _t: string) => [p]),
    remove: rec("remove", inner.remove?.bind(inner), (p: string) => [p]),
    rename: rec("rename", inner.rename?.bind(inner), (a: string, b: string) => [a, b]),
  };
}

// 审合 19:17 布局验收
it("沙盒布局：首次创建成功→data/；重建旧 data 归档到 <沙盒根>/_trash/data-<时间戳>；commit；正式根与 99-System 其它位置零写入", async () => {
  const files = recordWrites(memoryFiles(bcFiles()) /* 管理员 697dfa7 已修 walkSource：直接跑 Obsidian list 口径 */);
  const repo = makeWritableRepo(files);
  const readonlyHash = await hashTree(files, ROOTS.readonly);
  const first = await repo.createSandbox();
  expect(first).toMatchObject({ ok: true, value: { root: ROOTS.sandbox } });
  if (!first.ok) return;
  expect(first.value.copied).toBeGreaterThan(0);
  expect(first.value.copied).toBe(Object.keys(bcFiles()).length);
  expect(await files.read(`${ROOTS.sandbox}${FILES.pending.relative}`)).toBe(await files.read(`${ROOT}/${FILES.pending.relative}`));
  await files.write(`${ROOTS.sandbox}marker.txt`, "旧沙盒");
  const rebuilt = await repo.createSandbox({ rebuild: true });
  expect(rebuilt.ok).toBe(true);
  if (!rebuilt.ok) return;
  expect(rebuilt.value.archivedRoot?.startsWith(`${ROOTS.sandboxHome}_trash/data-`)).toBe(true);
  expect(await files.read(`${rebuilt.value.archivedRoot}/marker.txt`)).toBe("旧沙盒");
  await expect(files.read(`${ROOTS.sandbox}marker.txt`)).rejects.toThrow();
  const pending = await files.read(`${ROOTS.sandbox}${FILES.pending.relative}`);
  const c = await repo.commit((locked) => ({ ok: true, value: { actionId: "lay1",
    entries: [{ key: "pending", text: bumpSeqText(pending), expectSeq: locked.seq.pending ?? null }],
    journal: { day: "2026-01-05", line: '{"op":"x"}\n' } } }));
  expect(c.ok).toBe(true);
  const outside = files.touched.filter((t) => !t.slice(t.indexOf(":") + 1).startsWith(ROOTS.sandboxHome));
  expect(outside).toEqual([]);
  expect(files.touched.some((t) => t.includes(`${ROOTS.sandboxHome}_sw/`))).toBe(true);
  expect(await hashTree(files, ROOTS.readonly)).toEqual(readonlyHash);
  expect((await walkFiles(files, "99-System")).filter((p) => !p.startsWith(ROOTS.readonly) && !p.startsWith(ROOTS.sandboxHome))).toEqual([]);
});
