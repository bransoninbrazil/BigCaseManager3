import type { FilePort } from "./types";
import { SafeWriteError } from "./errors";
import { isMissing } from "./lock";
import { basenameOf, dirnameOf, joinPath } from "./paths";

export async function readIfPresent(files: FilePort, filePath: string): Promise<string | null> {
  try {
    return await files.read(filePath);
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

export async function exists(files: FilePort, filePath: string): Promise<boolean> {
  return await readIfPresent(files, filePath) !== null;
}

export async function ensureDir(files: FilePort, dir: string): Promise<void> {
  if (!dir) return;
  await files.mkdir(dir);
}

export async function tryRemove(files: FilePort, filePath: string): Promise<void> {
  if (!files.remove) return;
  try {
    await files.remove(filePath);
  } catch {
    // 尽力清理，忽略失败
  }
}

export async function availableTrashPath(
  files: FilePort,
  filePath: string,
  trashDir: string,
  reserved?: ReadonlySet<string>,
): Promise<string> {
  const base = basenameOf(filePath);
  let candidate = joinPath(trashDir, base);
  let n = 1;
  while (reserved?.has(candidate) || await exists(files, candidate)) {
    candidate = joinPath(trashDir, `${n}-${base}`);
    n += 1;
  }
  return candidate;
}

export async function moveToTrash(
  files: FilePort,
  filePath: string,
  trashDir: string,
): Promise<string> {
  if (!files.rename) {
    throw new SafeWriteError("missing_rename", "缺少 rename 能力，无法移入回收站");
  }
  await ensureDir(files, trashDir);
  const candidate = await availableTrashPath(files, filePath, trashDir);
  await files.rename(filePath, candidate);
  return candidate;
}

export async function moveAside(
  files: FilePort,
  filePath: string,
  trashDir: string,
): Promise<string> {
  return moveToTrash(files, filePath, trashDir);
}

export function requireRename(files: FilePort): NonNullable<FilePort["rename"]> {
  if (!files.rename) {
    throw new SafeWriteError("missing_rename", "FilePort 缺少 rename，禁止降级直接覆盖");
  }
  return files.rename.bind(files);
}

export function parentDirOf(filePath: string): string {
  return dirnameOf(filePath);
}
