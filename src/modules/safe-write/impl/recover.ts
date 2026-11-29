import type { FilePort } from "./types";
import { SafeWriteError } from "./errors";
import { exists, moveToTrash, requireRename } from "./fs-utils";
import { basenameOf } from "./paths";
import {
  DEFAULT_TRASH_DIR,
  manifestPathsOf,
  readManifest,
  renameManifest,
  type BatchManifest,
  type ManifestItem,
} from "./manifest";

const PENDING_PATTERN = /^\.sw-batch-(\d+)\.json$/;
const DONE_PATTERN = /^\.sw-batch-(\d+)\.done\.json$/;
const ROLLEDBACK_PATTERN = /^\.sw-batch-(\d+)\.rolledback\.json$/;
const DEFAULT_KEEP_MANIFESTS = 5;

export interface RecoverOptions {
  keepManifests?: number;
  /** 覆盖位置参数 dir；与 createSafeWriteV2 的 manifestDir 保持一致。 */
  manifestDir?: string;
  /** 仅为与工厂选项同形而接受；恢复不涉及锁。 */
  lockDir?: string;
  trashDir?: string;
}

export interface RecoverResult {
  recovered: number[];
  skipped: number[];
}

export async function recoverBatches(
  files: FilePort,
  dirArg: string,
  opts: RecoverOptions = {},
): Promise<RecoverResult> {
  const dir = opts.manifestDir ?? dirArg;
  const rename = requireRename(files);
  const trashDir = opts.trashDir ?? DEFAULT_TRASH_DIR;
  const keep = opts.keepManifests ?? DEFAULT_KEEP_MANIFESTS;
  const names = await files.list(dir);

  const pendingSeqs: number[] = [];
  const doneSeqs: number[] = [];
  const rolledbackSeqs: number[] = [];
  for (const rawName of names) {
    const name = basenameOf(rawName);
    const pending = PENDING_PATTERN.exec(name);
    if (pending) {
      pendingSeqs.push(Number(pending[1]));
      continue;
    }
    const done = DONE_PATTERN.exec(name);
    if (done) {
      doneSeqs.push(Number(done[1]));
      continue;
    }
    const rolled = ROLLEDBACK_PATTERN.exec(name);
    if (rolled) {
      rolledbackSeqs.push(Number(rolled[1]));
    }
  }

  pendingSeqs.sort((a, b) => a - b);
  const recovered: number[] = [];
  const skipped: number[] = [];

  for (const seq of pendingSeqs) {
    const paths = manifestPathsOf(dir, seq);
    let manifest: BatchManifest;
    try {
      manifest = await readManifest(files, paths.pending);
    } catch {
      skipped.push(seq);
      continue;
    }
    await rollbackManifest(files, manifest, trashDir);
    await renameManifest(files, paths.pending, paths.rolledback, trashDir);
    recovered.push(seq);
  }

  await pruneManifests(files, dir, doneSeqs, trashDir, keep);
  await pruneManifests(files, dir, rolledbackSeqs, trashDir, keep);

  // 避免未使用告警：rename 已通过 requireRename 校验
  void rename;

  return { recovered, skipped };
}

export async function rollbackManifest(
  files: FilePort,
  manifest: BatchManifest,
  trashDir: string,
): Promise<void> {
  const rename = requireRename(files);
  for (let i = manifest.items.length - 1; i >= 0; i -= 1) {
    const item = manifest.items[i];
    if (!item) continue;
    try {
      if (item.kind === "put") {
        await rollbackPut(files, item, trashDir, rename);
      } else {
        await rollbackRemove(files, item, trashDir, rename);
      }
    } catch (err) {
      throw new SafeWriteError("rollback_failed", "批次恢复失败", err);
    }
  }
}

async function rollbackPut(
  files: FilePort,
  item: ManifestItem,
  trashDir: string,
  rename: (from: string, to: string) => Promise<void>,
): Promise<void> {
  const bak = item.bak;
  const hadOriginal = item.hadOriginal === true;
  if (hadOriginal && bak && (await exists(files, bak))) {
    if (await exists(files, item.path)) {
      await moveToTrash(files, item.path, trashDir);
    }
    await rename(bak, item.path);
  } else if (!hadOriginal && (await exists(files, item.path))) {
    await moveToTrash(files, item.path, trashDir);
  }
  if (item.tmp && (await exists(files, item.tmp))) {
    await moveToTrash(files, item.tmp, trashDir);
  }
}

async function rollbackRemove(
  files: FilePort,
  item: ManifestItem,
  trashDir: string,
  rename: (from: string, to: string) => Promise<void>,
): Promise<void> {
  const trash = item.trash;
  if (!trash) return;
  if (await exists(files, item.path)) return;
  if (!(await exists(files, trash))) return;
  await rename(trash, item.path);
  void trashDir;
}

async function pruneManifests(
  files: FilePort,
  dir: string,
  seqs: number[],
  trashDir: string,
  keep: number,
): Promise<void> {
  if (seqs.length <= keep) return;
  const sorted = [...seqs].sort((a, b) => b - a);
  const drop = sorted.slice(keep);
  const names = await files.list(dir);
  for (const seq of drop) {
    for (const rawName of names) {
      const name = basenameOf(rawName);
      const done = DONE_PATTERN.exec(name);
      const rolled = ROLLEDBACK_PATTERN.exec(name);
      const matchedSeq = done ? Number(done[1]) : rolled ? Number(rolled[1]) : -1;
      if (matchedSeq === seq) {
        await moveToTrash(files, `${dir}/${name}`, trashDir);
      }
    }
  }
}
