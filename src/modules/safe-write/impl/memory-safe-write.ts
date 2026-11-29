// 测试替身：直接用真实 createSafeWriteV2 跑在内存 FilePort 上，写入顺序与线上一致
// （tmp → 旧改 bak → 新改名到位 → 回读；批内任一步失败整批回滚）。
// 只额外提供故障注入，不另写一套简化逻辑。签名与 bcm2-src 原 memorySafeWriteV2 兼容。
import type { FilePort } from "./types";
import type { ReadSeq, SafeWriteV2, TransactionPort } from "./tx-contract";
import { createSafeWriteV2, type SafeWriteDirs } from "./create-safe-write";

export type MemorySafeWriteStep = "tmp" | "backup" | "rename" | "readback";

export interface MemorySafeWriteFaults {
  /** 数据照写、日志追加失败（batch 返回 journal_failed 警告）。 */
  journal?: boolean;
  /** batch 一开始就抛 `{code}`，不写任何文件。 */
  batch?: string;
  /** copyTreeExclusive 一开始就抛 `{code}`。 */
  copy?: string;
  /** 在指定路径（或路径前缀，以 / 结尾）的某一步注入 I/O 失败，验证整批回滚。 */
  fail?: { path: string; step: MemorySafeWriteStep };
}

export interface MemorySafeWriteOptions extends SafeWriteDirs {
  readSeq?: ReadSeq;
  faults?: MemorySafeWriteFaults;
}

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

const TMP_RE = /\.tmp-\d+$/;
const BAK_RE = /\.bak-\d+$/;

function matches(target: string, rule: string): boolean {
  return rule.endsWith("/") ? target.startsWith(rule) : target === rule;
}

function injectFaults(files: FilePort, faults: MemorySafeWriteFaults, journalPath: () => string | null): FilePort {
  const fail = faults.fail;
  // 只有经 tmp 改名到位之后的读才算「回读」，预检读不受影响
  const landed = new Set<string>();
  const boom = (what: string, p: string): never => {
    throw new Error(`EIO(注入): ${what} ${p}`);
  };
  const isJournal = (p: string): boolean => {
    const j = journalPath();
    return j !== null && (p === j || p.replace(TMP_RE, "") === j);
  };
  const port: FilePort = {
    ...files,
    write: async (p, data) => {
      if (faults.journal && isJournal(p)) boom("write", p);
      if (fail?.step === "tmp" && TMP_RE.test(p) && matches(p.replace(TMP_RE, ""), fail.path)) boom("write", p);
      return files.write(p, data);
    },
    read: async (p) => {
      const text = await files.read(p);
      if (fail?.step === "readback" && landed.has(p) && matches(p, fail.path)) {
        return `${text}\u0000corrupt`;
      }
      return text;
    },
  };
  if (files.rename) {
    const rename = files.rename.bind(files);
    port.rename = async (from, to) => {
      if (fail?.step === "backup" && BAK_RE.test(to) && matches(from, fail.path)) boom("rename", from);
      if (fail?.step === "rename" && TMP_RE.test(from) && matches(to, fail.path)) boom("rename", from);
      await rename(from, to);
      if (TMP_RE.test(from)) landed.add(to);
      else landed.delete(to);
    };
  }
  if (files.append) {
    const append = files.append.bind(files);
    port.append = async (p, text) => {
      if (faults.journal && isJournal(p)) boom("append", p);
      return append(p, text);
    };
  }
  return port;
}

export function memorySafeWriteV2(files: FilePort, options: MemorySafeWriteOptions = {}): SafeWriteV2 {
  const faults = options.faults ?? {};
  let currentJournal: string | null = null;
  const port = injectFaults(files, faults, () => currentJournal);
  const dirs: SafeWriteDirs = {};
  if (options.manifestDir !== undefined) dirs.manifestDir = options.manifestDir;
  if (options.lockDir !== undefined) dirs.lockDir = options.lockDir;
  if (options.trashDir !== undefined) dirs.trashDir = options.trashDir;
  const real = createSafeWriteV2(port, { readSeq: options.readSeq ?? defaultReadSeq, ...dirs });

  return {
    version: 2,
    transaction: <T>(lockKey: string, run: (tx: TransactionPort) => Promise<T>): Promise<T> =>
      real.transaction(lockKey, (tx) => {
        const wrapped: TransactionPort = {
          read: (p) => tx.read(p),
          batch: async (entries, journal) => {
            if (typeof faults.batch === "string") throw { code: faults.batch };
            currentJournal = journal.path;
            try {
              return await tx.batch(entries, journal);
            } finally {
              currentJournal = null;
            }
          },
          copyTreeExclusive: async (source, target, opts) => {
            if (typeof faults.copy === "string") throw { code: faults.copy };
            return tx.copyTreeExclusive(source, target, opts);
          },
        };
        return run(wrapped);
      }),
  };
}
