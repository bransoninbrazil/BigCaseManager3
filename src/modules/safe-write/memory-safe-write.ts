// 测试替身：按 v2 契约在内存里实现 transaction/batch/copyTreeExclusive（单进程、无崩溃恢复）。
import type { FilePort, SafeWriteV2, ReadSeq, TransactionPort } from "./contract";

/** 故障注入：journal=true → 数据照写、日志追加失败（batch 返回 journal_failed 警告）；batch/copy 给码 → 抛 `{code}` 对象。 */
export interface MemorySafeWriteFaults { journal?: boolean; batch?: string; copy?: string }
export interface MemorySafeWriteOptions { readSeq?: ReadSeq; faults?: MemorySafeWriteFaults }

interface Fault { code: string; message?: string }
const fault = (code: string, message?: string): Fault => (message === undefined ? { code } : { code, message });

const defaultReadSeq: ReadSeq = (path, text) => {
  let raw = text;
  if (path.endsWith(".jsonl")) {
    const lines = text.split("\n").filter((l) => l.trim() !== "");
    const last = lines[lines.length - 1];
    if (last === undefined) return null;
    raw = last;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const seq = (parsed as { seq?: unknown }).seq;
    return typeof seq === "number" && Number.isInteger(seq) && seq >= 1 ? seq : null;
  } catch {
    return null;
  }
};

async function writeVerified(files: FilePort, path: string, text: string): Promise<void> {
  const tmp = `${path}.tmp`;
  const side = `${path}.old`;
  let existed = false;
  try { await files.stat!(path); existed = true; } catch { existed = false; }
  await files.write(tmp, text);
  if (existed) await files.rename!(path, side);
  await files.rename!(tmp, path);
  if (existed) await files.remove!(side);
  const back = await files.read(path);
  if (back !== text) throw fault("io_failed", `回读不一致: ${path}`);
}

async function appendLine(files: FilePort, path: string, line: string): Promise<void> {
  if (files.append) { await files.append(path, line); return; }
  let prev = "";
  try { prev = await files.read(path); } catch { prev = ""; }
  await files.write(path, prev + line);
}

/**
 * 审合时改（A）：FilePort.list 按 Obsidian 口径（直接子项、库相对完整路径）；递归走出 root 下全部文件路径。
 * 也兼容只返回子名的实现（不含 "/" 时按 dir 拼接）。跳过 isSymlink。
 */
export async function walkFiles(files: FilePort, root: string): Promise<string[]> {
  const out: string[] = [];
  const visit = async (dir: string): Promise<void> => {
    let names: string[];
    try { names = await files.list(dir); } catch { return; }
    const base = dir.replace(/\/+$/, "");
    for (const name of names) {
      const child = name.startsWith(`${base}/`) || base === "" ? name : `${base}/${name}`;
      if (files.isSymlink && (await files.isSymlink(child))) continue;
      let isFile = true;
      try { await files.read(child); } catch { isFile = false; }
      if (isFile) out.push(child);
      else await visit(child);
    }
  };
  await visit(root);
  return out;
}

async function exists(files: FilePort, path: string): Promise<boolean> {
  try { await files.stat!(path); return true; } catch { /* fallthrough */ }
  try { return (await files.list(path)).length > 0; } catch { return false; }
}

async function copyTree(files: FilePort, src: string, dst: string): Promise<number> {
  // 审合时改（A）：list 只列直接子项后改走 walkFiles 递归
  const base = src.replace(/\/+$/, "");
  const target = dst.replace(/\/+$/, "");
  let count = 0;
  for (const p of await walkFiles(files, base)) {
    const text = await files.read(p);
    await files.write(`${target}/${p.slice(base.length + 1)}`, text);
    count += 1;
  }
  return count;
}

/** 测试替身：按 v2 契约在内存里实现 transaction/batch/copyTreeExclusive（单进程、无崩溃恢复）。readSeq 缺省：JSON 顶层 seq，.jsonl 末行 seq。 */
export function memorySafeWriteV2(files: FilePort, options?: MemorySafeWriteOptions): SafeWriteV2 {
  const readSeq = options?.readSeq ?? defaultReadSeq;
  const faults = options?.faults ?? {};
  const locks = new Set<string>();

  const batch = async (
    entries: readonly { path: string; expectSeq: number | null; text: string }[],
    journal: { path: string; line: string },
  ): Promise<{ warnings: readonly { code: string; message?: string }[] }> => {
    if (typeof faults.batch === "string") throw fault(faults.batch);
    // 审合时改（A）：与管理员 impl TransactionImpl.batch 预检一致——缺文件只认 expectSeq=null；文件已存在而 expectSeq=null 也是 seq_conflict（即使读不出 seq）
    for (const e of entries) {
      let current: string | null;
      try { current = await files.read(e.path); } catch { current = null; }
      if (current === null) {
        if (e.expectSeq !== null) throw fault("seq_conflict", `文件不存在: ${e.path}`);
        continue;
      }
      if (e.expectSeq === null) throw fault("seq_conflict", `文件已存在: ${e.path}`);
      if (readSeq(e.path, current) !== e.expectSeq) throw fault("seq_conflict", `seq 不符: ${e.path}`);
    }
    for (const e of entries) await writeVerified(files, e.path, e.text);
    if (faults.journal === true) return { warnings: [fault("journal_failed")] };
    try {
      await appendLine(files, journal.path, journal.line);
      const back = await files.read(journal.path);
      if (!back.includes(journal.line)) throw fault("io_failed", "日志回读失败");
    } catch {
      return { warnings: [fault("journal_failed")] };
    }
    return { warnings: [] };
  };

  const copyTreeExclusive = async (
    src: string,
    dst: string,
    opts: { rebuild: boolean; archiveTo: string },
  ): Promise<number> => {
    if (typeof faults.copy === "string") throw fault(faults.copy);
    const present = await exists(files, dst);
    if (present && !opts.rebuild) throw fault("sandbox_exists", `目标已存在: ${dst}`);
    if (present) {
      if (await exists(files, opts.archiveTo)) throw fault("io_failed", `归档目标已占用: ${opts.archiveTo}`);
      await files.rename!(dst, opts.archiveTo);
    }
    return copyTree(files, src, dst);
  };

  const transaction = async <T>(lockKey: string, run: (tx: TransactionPort) => Promise<T>): Promise<T> => {
    if (locks.has(lockKey)) throw fault("seq_conflict", `锁已占用: ${lockKey}`);
    locks.add(lockKey);
    try {
      const tx: TransactionPort = {
        read: async (path) => {
          try { return await files.read(path); } catch { return null; }
        },
        batch,
        copyTreeExclusive,
      };
      return await run(tx);
    } finally {
      locks.delete(lockKey);
    }
  };

  return { version: 2, transaction };
}
