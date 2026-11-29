import type { FilePort, LockHandle } from "./types";
import { SafeWriteError } from "./errors";
import { joinPath } from "./paths";

export function isMissing(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "object" && "code" in err && typeof err.code === "string") {
    return err.code === "ENOENT";
  }
  const message = err instanceof Error ? err.message : String(err);
  return /^(ENOENT\b|(?:file )?not found\b|no such file or directory\b)/i.test(message);
}

export async function withLockFile<T>(
  files: FilePort,
  lockPath: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!files.claimExclusive) {
    throw new SafeWriteError("invalid", "FilePort 缺少 claimExclusive");
  }
  const handle = await files.claimExclusive(lockPath);
  try {
    return await fn();
  } finally {
    await handle.release();
  }
}

export async function claimDirectoryLock(
  files: FilePort,
  dir: string,
  opts: { staleMs?: number; now?: () => number } = {},
): Promise<LockHandle> {
  if (!files.claimExclusive) {
    throw new SafeWriteError("invalid", "FilePort 缺少 claimExclusive");
  }
  const lockPath = joinPath(dir, ".lock");
  const staleMs = opts.staleMs ?? 60_000;
  const now = opts.now ?? (() => Date.now());
  try {
    return await files.claimExclusive(lockPath);
  } catch (err) {
    if (!files.stat) {
      throw new SafeWriteError("invalid", "锁已存在且无法检查过期", err);
    }
    let mtimeMs: number;
    try {
      const info = await files.stat(lockPath);
      mtimeMs = info.mtimeMs;
    } catch (statErr) {
      throw new SafeWriteError("invalid", "无法读取锁状态", statErr);
    }
    if (now() - mtimeMs < staleMs) {
      throw new SafeWriteError("invalid", "锁被占用", err);
    }
    if (!files.remove) {
      throw new SafeWriteError("invalid", "锁过期但无法移除", err);
    }
    await files.remove(lockPath);
    return files.claimExclusive(lockPath);
  }
}
