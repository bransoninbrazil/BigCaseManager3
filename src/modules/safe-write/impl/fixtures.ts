import type { FilePort } from "./index";

export const FIXED_DATE = "2026-01-05";

export interface MemoryFiles extends FilePort {
  snapshot(): Map<string, string>;
  writeCount(): number;
}

export interface MemoryFilesOptions { withAppend?: boolean }

export function memoryFiles(initial: Record<string, string> = {}, opts: MemoryFilesOptions = {}): MemoryFiles {
  const store = new Map<string, string>();
  for (const [k, v] of Object.entries(initial)) store.set(k, v);
  let writes = 0;

  const files: MemoryFiles = {
    async list(folder: string): Promise<string[]> {
      const out: string[] = [];
      const seen = new Set<string>();
      const add = (name: string) => {
        if (!name || seen.has(name)) return;
        seen.add(name);
        out.push(name);
      };
      if (folder === "" || folder === ".") {
        for (const key of store.keys()) {
          const slash = key.indexOf("/");
          add(slash < 0 ? key : key.slice(0, slash));
        }
        return out;
      }
      const prefix = folder.endsWith("/") ? folder : `${folder}/`;
      for (const key of store.keys()) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          if (!rest) continue;
          const slash = rest.indexOf("/");
          // Obsidian adapter.list 口径：返回库相对完整路径
          add(prefix + (slash < 0 ? rest : rest.slice(0, slash)));
        }
      }
      return out;
    },
    async read(filePath: string): Promise<string> {
      const v = store.get(filePath);
      if (v === undefined) throw new Error(`ENOENT: ${filePath}`);
      return v;
    },
    async write(filePath: string, data: string): Promise<void> {
      writes += 1;
      store.set(filePath, data);
    },
    async mkdir(): Promise<void> {
      // 内存实现无需建目录
    },
    async rename(fromPath: string, toPath: string): Promise<void> {
      if (!store.has(fromPath)) throw new Error(`ENOENT: ${fromPath}`);
      if (store.has(toPath)) throw new Error(`EEXIST: ${toPath}`);
      const v = store.get(fromPath)!;
      store.delete(fromPath);
      store.set(toPath, v);
    },
    async remove(filePath: string): Promise<void> {
      if (!store.has(filePath)) throw new Error(`ENOENT: ${filePath}`);
      store.delete(filePath);
    },
    async stat(filePath: string): Promise<{ mtimeMs: number }> {
      if (!store.has(filePath)) throw new Error(`ENOENT: ${filePath}`);
      return { mtimeMs: 0 };
    },
    snapshot(): Map<string, string> {
      return new Map(store);
    },
    writeCount(): number {
      return writes;
    },
  };

  if (opts.withAppend) {
    files.append = async (path: string, text: string): Promise<void> => {
      writes += 1;
      const prev = store.get(path) ?? "";
      store.set(path, prev + text);
    };
  }

  return files;
}

/** 给已有端口补上 append：读出已有（没有则空）再写成 prev+text */
export function withAppend(files: FilePort): FilePort {
  return {
    ...files,
    async append(path: string, text: string): Promise<void> {
      let prev = "";
      try {
        prev = await files.read(path);
      } catch {
        prev = "";
      }
      await files.write(path, prev + text);
    },
  };
}

export function withoutRename(files: FilePort): FilePort {
  const wrapped: FilePort = {
    list: (folder) => files.list(folder),
    read: (filePath) => files.read(filePath),
    write: (filePath, data) => files.write(filePath, data),
    mkdir: (folder) => files.mkdir(folder),
  };
  if (files.remove) wrapped.remove = (p) => files.remove!(p);
  if (files.stat) wrapped.stat = (p) => files.stat!(p);
  return wrapped;
}

export function failRenameTo(files: FilePort, target: string): FilePort {
  const wrapped: FilePort = {
    list: (folder) => files.list(folder),
    read: (filePath) => files.read(filePath),
    write: (filePath, data) => files.write(filePath, data),
    mkdir: (folder) => files.mkdir(folder),
    rename: async (fromPath, toPath) => {
      // 只拦截 tmp→正式路径，不拦截 bak 回滚
      if (toPath === target && /\.tmp-\d+$/.test(fromPath)) {
        throw new Error(`EEXIST: ${toPath}`);
      }
      if (!files.rename) throw new Error("missing rename");
      return files.rename(fromPath, toPath);
    },
  };
  if (files.remove) wrapped.remove = (p) => files.remove!(p);
  if (files.stat) wrapped.stat = (p) => files.stat!(p);
  return wrapped;
}

export function corruptReadback(files: FilePort, target: string): FilePort {
  const wrapped: FilePort = {
    list: (folder) => files.list(folder),
    read: async (filePath) => {
      const v = await files.read(filePath);
      if (filePath === target) return `${v}#corrupt`;
      return v;
    },
    write: (filePath, data) => files.write(filePath, data),
    mkdir: (folder) => files.mkdir(folder),
  };
  if (files.rename) wrapped.rename = (a, b) => files.rename!(a, b);
  if (files.remove) wrapped.remove = (p) => files.remove!(p);
  if (files.stat) wrapped.stat = (p) => files.stat!(p);
  return wrapped;
}
