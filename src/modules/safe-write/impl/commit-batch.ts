import type { BatchOp, BatchOptions, FilePort } from "./types";
import { SafeWriteError } from "./errors";
import { bakPathOf, tmpPathOf } from "./paths";
import { availableTrashPath, ensureDir, exists, moveToTrash, parentDirOf, requireRename, tryRemove } from "./fs-utils";
import { nextSeq } from "./write-atomic";
import { rollbackManifest } from "./recover";
import {
  manifestDirOf,
  manifestPathsOf,
  renameManifest,
  writeManifest,
  type BatchManifest,
  type ManifestItem,
} from "./manifest";

const DEFAULT_TRASH_DIR = "_trash";

export async function commitBatch(
  files: FilePort,
  ops: BatchOp[],
  opts: BatchOptions = {},
): Promise<{ seq: number }> {
  const rename = requireRename(files);
  const trashDir = opts.trashDir ?? DEFAULT_TRASH_DIR;
  const seq = opts.seq ?? (await inferBatchSeq(files, ops));
  const manifestDir = manifestDirOf(opts);
  const manifestPaths = manifestPathsOf(manifestDir, seq);

  const manifest: BatchManifest = {
    seq,
    items: [],
  };
  const reservedTrashPaths = new Set<string>();
  for (const op of ops) {
    manifest.items.push(await buildManifestItem(files, op, seq, trashDir, reservedTrashPaths));
  }
  await writeManifest(files, manifestDir, manifest, trashDir);
  const rollback = async () => {
    await rollbackManifest(files, manifest, trashDir);
    await renameManifest(files, manifestPaths.pending, manifestPaths.rolledback, trashDir);
  };

  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index];
    if (!op) continue;
    try {
      if ("remove" in op && op.remove === true) {
        const movedTo = manifest.items[index]!.trash!;
        await ensureDir(files, trashDir);
        await rename(op.path, movedTo);
      } else if ("data" in op) {
        const bak = bakPathOf(op.path, seq);
        const tmp = tmpPathOf(op.path, seq);
        await ensureDir(files, parentDirOf(op.path));
        await files.write(tmp, op.data);
        const tmpRead = await files.read(tmp);
        if (tmpRead !== op.data) {
          await tryRemove(files, tmp);
          throw new SafeWriteError("tmp_write_failed", "批次临时文件回读不一致");
        }
        const hadOriginal = await exists(files, op.path);
        if (hadOriginal) {
          try {
            await rename(op.path, bak);
          } catch (err) {
            await tryRemove(files, tmp);
            throw new SafeWriteError("backup_failed", "批次备份失败", err);
          }
        }
        try {
          await rename(tmp, op.path);
        } catch (err) {
          await tryRemove(files, tmp);
          if (hadOriginal) {
            if (await exists(files, op.path)) {
              await moveToTrash(files, op.path, trashDir);
            }
            await rename(bak, op.path);
          }
          throw new SafeWriteError("rename_failed", "批次提交失败", err);
        }
        const finalRead = await files.read(op.path);
        if (finalRead !== op.data) {
          throw new SafeWriteError("readback_mismatch", "批次回读不一致");
        }
      } else {
        throw new SafeWriteError("invalid", "批次操作缺少 data 或 remove");
      }
    } catch (err) {
      const originalCode = err instanceof SafeWriteError ? err.code : "invalid";
      await rollback();
      throw new SafeWriteError("batch_failed", "批次执行失败", { code: originalCode, cause: err });
    }

    if (opts.onAfterItem) {
      await opts.onAfterItem(index);
    }
  }

  if (opts.onBeforeManifestDone) {
    await opts.onBeforeManifestDone();
  }

  try {
    await renameManifest(files, manifestPaths.pending, manifestPaths.done, trashDir);
  } catch (err) {
    await rollback();
    throw new SafeWriteError("batch_failed", "批次清单提交失败", err);
  }
  // Until the manifest is done, both rollback and crash recovery need the original backups.
  if (opts.keepBackups === 0) {
    for (const item of manifest.items) {
      if (item.kind === "put" && item.hadOriginal && item.bak) {
        try { await moveToTrash(files, item.bak, trashDir); } catch { /* Commit succeeded. Keep the backup if cleanup fails. */ }
      }
    }
  }

  return { seq };
}

async function buildManifestItem(
  files: FilePort, op: BatchOp, seq: number, trashDir: string, reservedTrashPaths: Set<string>,
): Promise<ManifestItem> {
  const hadOriginal = await exists(files, op.path);
  if ("remove" in op && op.remove === true) {
    const trash = await availableTrashPath(files, op.path, trashDir, reservedTrashPaths);
    reservedTrashPaths.add(trash);
    return { path: op.path, kind: "remove", status: "pending", hadOriginal, trash };
  }
  if ("data" in op) {
    return {
      path: op.path,
      kind: "put",
      status: "pending",
      tmp: tmpPathOf(op.path, seq),
      bak: bakPathOf(op.path, seq),
      hadOriginal,
    };
  }
  throw new SafeWriteError("invalid", "批次操作缺少 data 或 remove");
}

async function inferBatchSeq(files: FilePort, ops: BatchOp[]): Promise<number> {
  let max = 0;
  for (const op of ops) {
    const n = await nextSeq(files, op.path);
    if (n > max) max = n;
  }
  return max === 0 ? 1 : max;
}
