import type { FilePort, WriteAtomicOptions, WriteAtomicResult, WriteWarning } from "./types";
import { SafeWriteError } from "./errors";
import { bakPathOf, basenameOf, parseSeqSuffix, tmpPathOf } from "./paths";
import {
  ensureDir,
  exists,
  moveAside,
  moveToTrash,
  parentDirOf,
  requireRename,
  tryRemove,
} from "./fs-utils";

const DEFAULT_KEEP_BACKUPS = 5;
const DEFAULT_TRASH_DIR = "_trash";

export async function nextSeq(files: FilePort, path: string): Promise<number> {
  const dir = parentDirOf(path);
  const base = basenameOf(path);
  let names: string[] = [];
  try {
    names = await files.list(dir);
  } catch {
    names = [];
  }
  let max = 0;
  for (const name of names) {
    const t = parseSeqSuffix(name, base, "tmp");
    const b = parseSeqSuffix(name, base, "bak");
    if (t !== null && t > max) max = t;
    if (b !== null && b > max) max = b;
  }
  return max + 1;
}

export async function writeAtomic(
  files: FilePort,
  path: string,
  data: string,
  opts: WriteAtomicOptions = {},
): Promise<WriteAtomicResult> {
  const rename = requireRename(files);
  const seq = opts.seq ?? (await nextSeq(files, path));
  const keepBackups = opts.keepBackups ?? DEFAULT_KEEP_BACKUPS;
  const trashDir = opts.trashDir ?? DEFAULT_TRASH_DIR;
  const tmp = tmpPathOf(path, seq);
  const bak = bakPathOf(path, seq);
  const warnings: WriteWarning[] = [];

  await ensureDir(files, parentDirOf(path));

  // a. 写 tmp 并回读校验
  try {
    await files.write(tmp, data);
  } catch (err) {
    await tryRemove(files, tmp);
    throw new SafeWriteError("tmp_write_failed", "写入临时文件失败", err);
  }
  let tmpRead: string;
  try {
    tmpRead = await files.read(tmp);
  } catch (err) {
    await tryRemove(files, tmp);
    throw new SafeWriteError("tmp_write_failed", "回读临时文件失败", err);
  }
  if (tmpRead !== data) {
    await tryRemove(files, tmp);
    throw new SafeWriteError("tmp_write_failed", "临时文件回读不一致");
  }

  const hadOriginal = await exists(files, path);

  // b. 备份原文件（keepBackups=0 且原文件存在时也先改名为 bak，不再先 remove）
  if (hadOriginal) {
    try {
      await rename(path, bak);
    } catch (err) {
      await tryRemove(files, tmp);
      throw new SafeWriteError("backup_failed", "备份原文件失败", err);
    }
  }

  // c. 提交 tmp → path
  try {
    await rename(tmp, path);
  } catch (err) {
    await rollbackAfterRenameFailure(files, path, bak, hadOriginal, trashDir, err);
    throw new SafeWriteError("rename_failed", "提交临时文件失败", err);
  }

  // d. 回读校验
  await verifyFinal(files, path, data, bak, hadOriginal, trashDir);

  // e. keepBackups=0：回读成功后把本次 bak 挪到 _trash；失败则 bak 改回原名并回滚
  if (keepBackups === 0) {
    if (hadOriginal) {
      try {
        await moveToTrash(files, bak, trashDir);
      } catch (err) {
        await rollbackAfterReadbackFailure(files, path, bak, hadOriginal, trashDir, err);
        throw new SafeWriteError("backup_failed", "无法将临时备份移入回收站", err);
      }
    }
    return { seq, warnings };
  }

  // f. 备份轮转（失败不阻断，记入 warnings）
  await rotateBackups(files, path, keepBackups, trashDir, warnings);

  return { seq, warnings };
}

async function verifyFinal(
  files: FilePort,
  path: string,
  data: string,
  bak?: string,
  hadOriginal?: boolean,
  trashDir?: string,
): Promise<void> {
  let finalRead: string;
  try {
    finalRead = await files.read(path);
  } catch (err) {
    if (bak !== undefined && hadOriginal !== undefined && trashDir !== undefined) {
      await rollbackAfterReadbackFailure(files, path, bak, hadOriginal, trashDir, err);
    }
    throw new SafeWriteError("readback_mismatch", "回读正式文件失败", err);
  }
  if (finalRead !== data) {
    if (bak !== undefined && hadOriginal !== undefined && trashDir !== undefined) {
      await rollbackAfterReadbackFailure(files, path, bak, hadOriginal, trashDir, undefined);
    }
    throw new SafeWriteError("readback_mismatch", "正式文件回读不一致");
  }
}

async function rollbackAfterRenameFailure(
  files: FilePort,
  path: string,
  bak: string,
  hadOriginal: boolean,
  trashDir: string,
  cause: unknown,
): Promise<void> {
  const rename = files.rename;
  if (!rename) return;
  // 若目标 path 已存在（坏目标），先挪走，不能覆盖
  if (await exists(files, path)) {
    try {
      await moveAside(files, path, trashDir);
    } catch (err) {
      throw new SafeWriteError("rollback_failed", "回滚时无法挪走坏目标", err);
    }
  }
  if (hadOriginal) {
    try {
      await rename(bak, path);
    } catch (err) {
      throw new SafeWriteError("rollback_failed", "回滚备份失败", err);
    }
  }
  void cause;
}

async function rollbackAfterReadbackFailure(
  files: FilePort,
  path: string,
  bak: string,
  hadOriginal: boolean,
  trashDir: string,
  cause: unknown,
): Promise<void> {
  const rename = files.rename;
  if (!rename) return;
  if (await exists(files, path)) {
    try {
      await moveAside(files, path, trashDir);
    } catch (err) {
      throw new SafeWriteError("rollback_failed", "回滚时无法挪走坏文件", err);
    }
  }
  if (hadOriginal) {
    try {
      await rename(bak, path);
    } catch (err) {
      throw new SafeWriteError("rollback_failed", "回滚备份失败", err);
    }
  }
  void cause;
}

async function rotateBackups(
  files: FilePort,
  path: string,
  keepBackups: number,
  trashDir: string,
  warnings: WriteWarning[],
): Promise<void> {
  const rename = files.rename;
  if (!rename) return;
  const dir = parentDirOf(path);
  const base = basenameOf(path);
  let names: string[] = [];
  try {
    names = await files.list(dir);
  } catch {
    return;
  }
  const seqs: number[] = [];
  for (const name of names) {
    const n = parseSeqSuffix(name, base, "bak");
    if (n !== null) seqs.push(n);
  }
  seqs.sort((a, b) => b - a);
  const excess = seqs.slice(Math.max(0, keepBackups));
  for (const n of excess) {
    const bak = bakPathOf(path, n);
    try {
      await moveToTrash(files, bak, trashDir);
    } catch (err) {
      // 轮转失败不阻断主流程，记入 warnings
      const message = err instanceof Error ? err.message : String(err);
      warnings.push({ code: "backup_failed", message });
    }
  }
}
