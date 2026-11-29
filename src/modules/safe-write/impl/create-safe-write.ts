import type { FilePort } from "./types";
import { commitBatch } from "./commit-batch";
import { writeAtomic } from "./write-atomic";
import { withLocalTransactionLock } from "./local-transaction-lock";
import { exists, ensureDir, moveToTrash, readIfPresent } from "./fs-utils";
import { isMissing } from "./lock";
import { joinPath, dirnameOf, basenameOf } from "./paths";
import type {
  BatchResult,
  ReadSeq,
  SafeWriteV2,
  SafeWriteV2Fault,
  SafeWriteV2FaultCode,
  TransactionPort,
} from "./tx-contract";

const LOCK_ROOT = "_sw/locks";
const TRASH_ROOT = "_trash";
const MANIFEST_ROOT = "_sw";

/** 目录选项：不传保持默认（_sw / _sw/locks / _trash）。沙盒期由调用方传入沙盒内路径。 */
// 审合时改（A）：SafeWriteDirs 以 safe-write/contract.ts 为准，这里只 import type 再转出，不重复定义。
import type { SafeWriteDirs } from "../contract";
export type { SafeWriteDirs };

interface ResolvedDirs {
  manifestDir: string;
  lockDir: string;
  trashDir: string;
  keepBackups?: number;
}

function resolveDirs(d: SafeWriteDirs & { keepBackups?: number } = {}): ResolvedDirs {
  return {
    manifestDir: d.manifestDir ?? MANIFEST_ROOT,
    lockDir: d.lockDir ?? LOCK_ROOT,
    trashDir: d.trashDir ?? TRASH_ROOT,
    keepBackups: d.keepBackups,
  };
}

function fault(code: SafeWriteV2FaultCode, message?: string): SafeWriteV2Fault {
  return message === undefined ? { code } : { code, message };
}

function safeKey(lockKey: string): string {
  return lockKey.replace(/\//g, "_");
}

function isPrefixDir(parent: string, child: string): boolean {
  if (parent === child) return false;
  const p = parent.endsWith("/") ? parent : parent + "/";
  return child.startsWith(p);
}

function normalizeLine(line: string): string {
  return line.endsWith("\n") ? line : line + "\n";
}

async function tryRead(files: FilePort, path: string): Promise<string | null> {
  try {
    return await files.read(path);
  } catch {
    return null;
  }
}

async function tryList(files: FilePort, folder: string): Promise<string[] | null> {
  try {
    return await files.list(folder);
  } catch {
    return null;
  }
}

async function isSymlink(files: FilePort, path: string): Promise<boolean> {
  const fn = (files as FilePort & { isSymlink?(p: string): Promise<boolean> }).isSymlink;
  if (typeof fn !== "function") return false;
  try {
    return await fn.call(files, path);
  } catch {
    return false;
  }
}

async function acquireLock(files: FilePort, lockPath: string): Promise<void> {
  if (typeof files.rename !== "function" || typeof files.remove !== "function") {
    throw fault("safe_write_unavailable", "FilePort 缺少 rename/remove");
  }
  const dir = dirnameOf(lockPath);
  let names: string[];
  try {
    await ensureDir(files, dir);
    names = await files.list(dir);
  } catch (err) {
    throw fault("io_failed", err instanceof Error ? err.message : String(err));
  }
  // A rename may replace its destination. Respect existing markers even if another client wrote them.
  if (names.some((name) => basenameOf(name) === basenameOf(lockPath))) {
    throw fault("seq_conflict", "锁已被占用");
  }
  const tmp = `${lockPath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    await files.write(tmp, "lock");
  } catch (err) {
    throw fault("io_failed", err instanceof Error ? err.message : String(err));
  }
  try {
    await files.rename(tmp, lockPath);
  } catch (err) {
    try {
      await files.remove(tmp);
    } catch {
      // 清理失败忽略
    }
    const msg = err instanceof Error ? err.message : String(err);
    if ((await exists(files, lockPath)) || /EEXIST|exists/i.test(msg)) {
      throw fault("seq_conflict", "锁已被占用");
    }
    throw fault("io_failed", msg);
  }
}

async function releaseLock(files: FilePort, lockPath: string, trashDir: string): Promise<void> {
  try {
    await moveToTrash(files, lockPath, trashDir);
  } catch {
    // 释放失败不掩盖主流程结果
  }
}

function readSeqFor(readSeq: ReadSeq, path: string, text: string): number | null {
  try {
    const v = readSeq(path, text);
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}

async function appendJournal(
  files: FilePort,
  journal: { path: string; line: string },
  trashDir: string,
): Promise<void> {
  // undo 整文件回写时 line 为空：不再追加，避免破坏已恢复内容
  if (journal.line === "") return;
  const line = normalizeLine(journal.line);
  if (typeof files.append === "function") {
    await files.append(journal.path, line);
    return;
  }
  const prev = (await readIfPresent(files, journal.path)) ?? "";
  const next = prev + line;
  await writeAtomic(files, journal.path, next, { keepBackups: 0, trashDir });
}

async function targetExists(files: FilePort, target: string): Promise<boolean> {
  const listed = await tryList(files, target);
  if (listed !== null && listed.length > 0) return true;
  if (!files.stat) return exists(files, target);
  try {
    await files.stat(target);
    return true;
  } catch (err) {
    if (isMissing(err)) return false;
    throw err;
  }
}

interface WalkEntry {
  rel: string;
  text: string;
}

async function walkSource(
  files: FilePort,
  source: string,
  opts: { requireFiles?: boolean } = {},
): Promise<WalkEntry[]> {
  const out: WalkEntry[] = [];
  let sawNames = false;
  const visit = async (dir: string, relPrefix: string): Promise<boolean> => {
    const names = await tryList(files, dir);
    if (names === null) return false;
    for (const name of names) {
      // list 可能返回子名，也可能返回库相对完整路径（Obsidian adapter.list），统一取末段
      const leaf = basenameOf(name);
      if (!leaf) continue;
      sawNames = true;
      const childPath = joinPath(dir, leaf);
      const rel = relPrefix === "" ? leaf : `${relPrefix}/${leaf}`;
      if (await isSymlink(files, childPath)) {
        continue;
      }
      const text = await tryRead(files, childPath);
      if (text !== null) {
        out.push({ rel, text });
      }
      // 无论是否读到文件，都尝试把该名字当目录继续走
      await visit(childPath, rel);
    }
    return true;
  };
  const listed = await visit(source, "");
  if (out.length === 0 && (sawNames || (listed && opts.requireFiles === true))) {
    throw fault("io_failed", `目录存在但未遍历到任何文件: ${source}`);
  }
  return out;
}

async function archiveTree(
  files: FilePort,
  target: string,
  archiveTo: string,
  trashDir: string,
): Promise<void> {
  if (typeof files.rename !== "function") {
    throw fault("safe_write_unavailable", "FilePort 缺少 rename");
  }
  const entries = await walkSource(files, target);
  const moved: { from: string; to: string }[] = [];
  try {
    for (const entry of entries) {
      const from = joinPath(target, entry.rel);
      const to = joinPath(archiveTo, entry.rel);
      await ensureDir(files, dirnameOf(to));
      await files.rename(from, to);
      moved.push({ from, to });
    }
  } catch (err) {
    for (let i = moved.length - 1; i >= 0; i -= 1) {
      const item = moved[i];
      if (!item) continue;
      try {
        if (await exists(files, item.from)) {
          await moveToTrash(files, item.from, trashDir);
        }
        await files.rename!(item.to, item.from);
      } catch {
        // 尽力把已搬走的文件放回目标，失败不掩盖归档错误
      }
    }
    throw fault("io_failed", err instanceof Error ? err.message : String(err));
  }
}

class TransactionImpl implements TransactionPort {
  constructor(
    private readonly files: FilePort,
    private readonly readSeq: ReadSeq,
    private readonly dirs: ResolvedDirs,
  ) {}

  async read(path: string): Promise<string | null> {
    try {
      return await readIfPresent(this.files, path);
    } catch (err) {
      throw fault("io_failed", err instanceof Error ? err.message : String(err));
    }
  }

  async batch(
    entries: readonly { path: string; expectSeq: number | null; text: string }[],
    journal: { path: string; line: string },
  ): Promise<BatchResult> {
    // 全批预检
    for (const entry of entries) {
      const current = await this.read(entry.path);
      if (current === null) {
        if (entry.expectSeq !== null) {
          throw fault("seq_conflict", `文件不存在: ${entry.path}`);
        }
        continue;
      }
      if (entry.expectSeq === null) {
        throw fault("seq_conflict", `文件已存在: ${entry.path}`);
      }
      const seq = readSeqFor(this.readSeq, entry.path, current);
      if (seq !== entry.expectSeq) {
        throw fault("seq_conflict", `seq 不符: ${entry.path}`);
      }
    }

    const ops = entries.map((e) => ({ path: e.path, data: e.text }));
    try {
      await commitBatch(this.files, ops, {
        manifestDir: this.dirs.manifestDir,
        trashDir: this.dirs.trashDir,
        keepBackups: this.dirs.keepBackups,
      });
    } catch (err) {
      throw fault("io_failed", err instanceof Error ? err.message : String(err));
    }

    try {
      await appendJournal(this.files, journal, this.dirs.trashDir);
    } catch (err) {
      // 数据已提交：journal 失败不抛，记入 warnings
      const message = err instanceof Error ? err.message : String(err);
      return { warnings: [{ code: "journal_failed", message }] };
    }
    return { warnings: [] };
  }

  async copyTreeExclusive(
    source: string,
    target: string,
    options: { rebuild: boolean; archiveTo: string },
  ): Promise<number> {
    if (source === target || isPrefixDir(source, target) || isPrefixDir(target, source)) {
      throw fault("io_failed", "源与目标不得互相包含");
    }

    const targetPresent = await targetExists(this.files, target);
    if (targetPresent) {
      if (!options.rebuild) {
        throw fault("sandbox_exists", `目标已存在: ${target}`);
      }
      try {
        await archiveTree(this.files, target, options.archiveTo, this.dirs.trashDir);
      } catch (err) {
        if (err && typeof err === "object" && "code" in err) throw err;
        throw fault("io_failed", err instanceof Error ? err.message : String(err));
      }
    }

    const entries = await walkSource(this.files, source, { requireFiles: true });
    try {
      await ensureDir(this.files, target);
      for (const entry of entries) {
        const dest = joinPath(target, entry.rel);
        await ensureDir(this.files, dirnameOf(dest));
        await this.files.write(dest, entry.text);
      }
    } catch (err) {
      throw fault("io_failed", err instanceof Error ? err.message : String(err));
    }
    return entries.length;
  }
}

class SafeWriteV2Impl implements SafeWriteV2 {
  readonly version = 2 as const;

  constructor(
    private readonly files: FilePort,
    private readonly readSeq: ReadSeq,
    private readonly dirs: ResolvedDirs,
  ) {}

  async transaction<T>(
    lockKey: string,
    run: (tx: TransactionPort) => Promise<T>,
  ): Promise<T> {
    const lockPath = joinPath(this.dirs.lockDir, `${safeKey(lockKey)}.lock`);
    return withLocalTransactionLock(this.files, lockPath, async () => {
      await acquireLock(this.files, lockPath);
      try {
        const tx = new TransactionImpl(this.files, this.readSeq, this.dirs);
        return await run(tx);
      } finally {
        await releaseLock(this.files, lockPath, this.dirs.trashDir);
      }
    });
  }
}

export function createSafeWriteV2(
  files: FilePort,
  opts: { readSeq: ReadSeq; keepBackups?: number } & SafeWriteDirs,
): SafeWriteV2 {
  return new SafeWriteV2Impl(files, opts.readSeq, resolveDirs(opts));
}
