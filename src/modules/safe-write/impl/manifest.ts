import type { FilePort } from "./types";
import { SafeWriteError } from "./errors";
import { ensureDir, exists, moveToTrash, parentDirOf, requireRename } from "./fs-utils";
import { writeAtomic } from "./write-atomic";

const DEFAULT_MANIFEST_DIR = "_sw";
const DEFAULT_TRASH_DIR = "_trash";

export type ManifestItemKind = "put" | "remove";
export type ManifestItemStatus = "pending" | "committed";

export interface ManifestItem {
  path: string;
  kind: ManifestItemKind;
  status: ManifestItemStatus;
  tmp?: string;
  bak?: string;
  hadOriginal?: boolean;
  trash?: string;
}

export interface BatchManifest {
  seq: number;
  items: ManifestItem[];
}

export interface ManifestPaths {
  dir: string;
  pending: string;
  done: string;
  rolledback: string;
}

export function manifestDirOf(opts: { manifestDir?: string; lockDir?: string }): string {
  return opts.manifestDir ?? opts.lockDir ?? DEFAULT_MANIFEST_DIR;
}

export function manifestPathsOf(dir: string, seq: number): ManifestPaths {
  return {
    dir,
    pending: `${dir}/.sw-batch-${seq}.json`,
    done: `${dir}/.sw-batch-${seq}.done.json`,
    rolledback: `${dir}/.sw-batch-${seq}.rolledback.json`,
  };
}

export async function writeManifest(
  files: FilePort,
  dir: string,
  manifest: BatchManifest,
  trashDir: string = DEFAULT_TRASH_DIR,
): Promise<void> {
  await ensureDir(files, dir);
  const target = manifestPathsOf(dir, manifest.seq).pending;
  const body = JSON.stringify(manifest, null, 2);
  try {
    await writeAtomic(files, target, body, { keepBackups: 0, trashDir });
  } catch (err) {
    throw new SafeWriteError("journal_mismatch", "批次清单写入失败", err);
  }
}

export async function readManifest(files: FilePort, filePath: string): Promise<BatchManifest> {
  const raw = await files.read(filePath);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new SafeWriteError("journal_mismatch", "批次清单解析失败", err);
  }
  if (!isManifest(parsed)) {
    throw new SafeWriteError("journal_mismatch", "批次清单结构不合法");
  }
  return parsed;
}

function isManifest(value: unknown): value is BatchManifest {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { seq?: unknown; items?: unknown };
  if (typeof v.seq !== "number") return false;
  if (!Array.isArray(v.items)) return false;
  return v.items.every((item) => {
    if (typeof item !== "object" || item === null) return false;
    const it = item as { path?: unknown; kind?: unknown; status?: unknown };
    return (
      typeof it.path === "string" &&
      (it.kind === "put" || it.kind === "remove") &&
      (it.status === "pending" || it.status === "committed")
    );
  });
}

export async function renameManifest(
  files: FilePort,
  fromPath: string,
  toPath: string,
  trashDir: string,
): Promise<void> {
  const rename = requireRename(files);
  if (await exists(files, toPath)) {
    await moveToTrash(files, toPath, trashDir);
  }
  await rename(fromPath, toPath);
}

export async function ensureManifestParent(files: FilePort, dir: string): Promise<void> {
  await ensureDir(files, parentDirOf(`${dir}/x`));
}

export { DEFAULT_MANIFEST_DIR, DEFAULT_TRASH_DIR };
