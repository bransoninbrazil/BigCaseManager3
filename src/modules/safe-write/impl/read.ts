import type { FilePort } from "./types";
import { SafeWriteError } from "./errors";

export async function readText(files: FilePort, filePath: string): Promise<string> {
  return files.read(filePath);
}

export async function listPaths(files: FilePort, folder: string): Promise<string[]> {
  return files.list(folder);
}

export function readOnly(files: FilePort): FilePort {
  const deny = (): never => {
    throw new SafeWriteError("invalid", "只读端口禁止写操作");
  };
  const wrapped: FilePort = {
    list: (folder) => files.list(folder),
    read: (filePath) => files.read(filePath),
    write: async () => deny(),
    mkdir: async () => deny(),
    rename: async () => deny(),
    remove: async () => deny(),
    append: async () => deny(),
  };
  if (files.stat) {
    wrapped.stat = (filePath) => files.stat!(filePath);
  }
  return wrapped;
}
