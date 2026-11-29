// 测试专用内存 FilePort。逐字复制自 dev-modules/safe-write/testing/memory-files.ts（sha256 6252a4e8d03d70d8），仅改 import。
// 仅供测试的内存 FilePort，不从包入口导出。引用路径：safe-write/testing/memory-files.ts
import type { FilePort } from "./contract";
import { walkFiles } from "./memory-safe-write";

export function memoryFiles(initial?: Record<string, string>): FilePort & { dump(path: string): string | undefined } {
  const store = new Map<string, string>();
  const mtimes = new Map<string, number>();
  const dirs = new Map<string, number>();
  const chains = new Map<string, Promise<void>>();
  const tick = (): number => Date.now();

  const hasDir = (folder: string): boolean => {
    if (dirs.has(folder)) return true;
    const prefix = `${folder}/`;
    for (const key of store.keys()) if (key.startsWith(prefix)) return true;
    for (const key of dirs.keys()) if (key.startsWith(prefix) || key === folder) return true;
    return false;
  };

  if (initial) {
    for (const [k, v] of Object.entries(initial)) {
      store.set(k, v);
      mtimes.set(k, tick());
    }
  }

  const port: FilePort & { dump(path: string): string | undefined } = {
    // 审合时改（A）：list 口径统一为 Obsidian DataAdapter.list——只列直接子项（文件+子目录），返回库相对完整路径、无尾斜杠；
    // 原逐字复制版返回全部后代，与 Obsidian 不符。目录不存在返回 []（同管理员 adapterFiles 对 ENOENT 的处理）。
    async list(folder) {
      const base = folder.replace(/\/+$/, "");
      const prefix = base === "" || base === "." ? "" : `${base}/`;
      const out: string[] = [];
      const add = (key: string) => {
        if (!key.startsWith(prefix)) return;
        const rest = key.slice(prefix.length);
        if (rest === "") return;
        const slash = rest.indexOf("/");
        const child = prefix + (slash < 0 ? rest : rest.slice(0, slash));
        if (!out.includes(child)) out.push(child);
      };
      for (const key of store.keys()) add(key);
      for (const key of dirs.keys()) add(key);
      return out;
    },
    async read(filePath) {
      const value = store.get(filePath);
      if (value === undefined) throw new Error(`ENOENT: ${filePath}`);
      return value;
    },
    async write(filePath, data) {
      store.set(filePath, data);
      mtimes.set(filePath, tick());
    },
    async append(filePath, text) {
      const prev = store.get(filePath) ?? "";
      store.set(filePath, prev + text);
      mtimes.set(filePath, tick());
    },
    async isSymlink(_filePath) {
      return false;
    },
    async mkdir(folder) {
      dirs.set(folder, tick());
    },
    async remove(filePath) {
      const prefix = `${filePath}/`;
      let removed = store.delete(filePath);
      mtimes.delete(filePath);
      if (dirs.delete(filePath)) removed = true;
      for (const key of [...store.keys()]) {
        if (key.startsWith(prefix)) {
          store.delete(key);
          mtimes.delete(key);
          removed = true;
        }
      }
      for (const key of [...dirs.keys()]) {
        if (key.startsWith(prefix)) {
          dirs.delete(key);
          removed = true;
        }
      }
      if (!removed) throw new Error(`ENOENT: ${filePath}`);
    },
    async rename(fromPath, toPath) {
      const fromPrefix = `${fromPath}/`;
      const toPrefix = `${toPath}/`;
      const hasFrom = store.has(fromPath) || dirs.has(fromPath) || hasDir(fromPath);
      if (!hasFrom) throw new Error(`ENOENT: ${fromPath}`);
      const destBusy = store.has(toPath) || dirs.has(toPath) || hasDir(toPath);
      if (destBusy) throw new Error(`EEXIST: ${toPath}`);
      const fileMoves: Array<[string, string]> = [];
      if (store.has(fromPath)) fileMoves.push([fromPath, toPath]);
      for (const key of store.keys()) {
        if (key.startsWith(fromPrefix)) fileMoves.push([key, `${toPath}/${key.slice(fromPrefix.length)}`]);
      }
      const dirMoves: Array<[string, string]> = [];
      if (dirs.has(fromPath)) dirMoves.push([fromPath, toPath]);
      for (const key of dirs.keys()) {
        if (key.startsWith(fromPrefix)) dirMoves.push([key, `${toPath}/${key.slice(fromPrefix.length)}`]);
      }
      const t = tick();
      for (const [from, to] of fileMoves) {
        store.set(to, store.get(from)!);
        mtimes.set(to, t);
        store.delete(from);
        mtimes.delete(from);
      }
      for (const [from, to] of dirMoves) {
        dirs.set(to, t);
        dirs.delete(from);
      }
      if (fileMoves.length === 0 && dirMoves.length === 0) dirs.set(toPath, t);
    },
    async stat(filePath) {
      if (store.has(filePath)) return { mtimeMs: mtimes.get(filePath) ?? 0 };
      if (dirs.has(filePath)) return { mtimeMs: dirs.get(filePath) ?? 0 };
      const prefix = `${filePath}/`;
      let max = 0;
      let found = false;
      for (const [key, time] of mtimes) {
        if (key.startsWith(prefix)) {
          found = true;
          if (time > max) max = time;
        }
      }
      for (const [key, time] of dirs) {
        if (key === filePath || key.startsWith(prefix)) {
          found = true;
          if (time > max) max = time;
        }
      }
      if (!found) throw new Error(`ENOENT: ${filePath}`);
      return { mtimeMs: max };
    },
    async claimExclusive(filePath) {
      const prev = chains.get(filePath) ?? Promise.resolve();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const next = prev.then(() => gate);
      chains.set(filePath, next);
      await prev;
      let released = false;
      return {
        async release() {
          if (released) return;
          released = true;
          release();
          if (chains.get(filePath) === next) chains.delete(filePath);
        },
      };
    },
    dump(path) {
      return store.get(path);
    },
  };
  return port;
}


/** 只读 FilePort：任何写类调用都抛错并计数，用于「load 绝对只读」验收。 */
export function readOnlyFiles(inner: FilePort): FilePort & { writes: string[] } {
  const writes: string[] = [];
  const deny = (what: string) => async (p: string): Promise<never> => {
    writes.push(`${what}:${p}`);
    throw new Error(`EACCES: 只读 FilePort 拒绝 ${what} ${p}`);
  };
  return {
    writes,
    list: (f) => inner.list(f),
    read: (p) => inner.read(p),
    stat: inner.stat ? (p) => inner.stat!(p) : undefined,
    write: deny("write"),
    mkdir: deny("mkdir"),
    rename: deny("rename"),
    remove: deny("remove"),
    claimExclusive: deny("claimExclusive") as unknown as FilePort["claimExclusive"],
  };
}

/** 文件快照哈希（FNV-1a，够做前后比对）。审合时改（A）：list 改为只列直接子项后，经 walkFiles 递归。 */
export async function hashTree(files: FilePort, root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of (await walkFiles(files, root)).sort()) {
    let text: string;
    try { text = await files.read(p); } catch { continue; }
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    out[p] = `${text.length}:${h.toString(16)}`;
  }
  return out;
}
export { walkFiles };
// 审合时改（A）：替身改用 impl 版（真实 createSafeWriteV2 + 内存 FilePort，整批回滚；开发模块管理员 bcd79d8）
export { memorySafeWriteV2 } from "./impl";
export type { MemorySafeWriteFaults, MemorySafeWriteOptions, MemorySafeWriteStep } from "./impl";
