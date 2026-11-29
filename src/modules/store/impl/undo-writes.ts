/** 每次成功 commit 前留可撤销快照；只撤销最近一条。不从本文件回头调用 source 的值导出。 */
import type { FileKey, Repo, Snapshot, BuildBatch, RepoResult } from "../../repo/contract";
import { OFFICIAL_DIRS, ROOTS, SANDBOX_DIRS } from "../../repo/contract";
import type { RecentWrite } from "../contract";
import type { StoreRuntime } from "./source";

export interface StoredUndo extends RecentWrite {
  files: Record<string, string | null>;
  journal?: { day: string; text: string };
}

function undoDirOf(rt: StoreRuntime): string {
  const dir = rt.kind === "sandbox" ? SANDBOX_DIRS.undoDir : OFFICIAL_DIRS.undoDir;
  return dir.endsWith("/") ? dir : `${dir}/`;
}

function indexPath(rt: StoreRuntime): string {
  return `${undoDirOf(rt)}index.json`;
}

function itemPath(rt: StoreRuntime, id: string): string {
  return `${undoDirOf(rt)}${id}.json`;
}

async function readJson(rt: StoreRuntime, path: string): Promise<unknown | null> {
  try {
    return JSON.parse(await rt.files.read(path)) as unknown;
  } catch {
    return null;
  }
}

async function writeText(rt: StoreRuntime, path: string, text: string): Promise<void> {
  const dir = path.slice(0, path.lastIndexOf("/"));
  if (dir) {
    try { await rt.files.mkdir(dir); } catch { /* 已存在 */ }
  }
  await rt.files.write(path, text);
}

export function recentWritesOf(rt: StoreRuntime): RecentWrite[] {
  return (rt.recentWrites ?? []).map(({ id, time, summary, keys }) => ({ id, time, summary, keys }));
}

export async function loadRecentWrites(rt: StoreRuntime): Promise<void> {
  const raw = await readJson(rt, indexPath(rt));
  const rec = raw !== null && typeof raw === "object" ? raw as { items?: unknown } : null;
  const items = rec && Array.isArray(rec.items) ? rec.items : [];
  const out: RecentWrite[] = [];
  for (const it of items) {
    if (it === null || typeof it !== "object") continue;
    const row = it as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.time !== "string") continue;
    const keys = Array.isArray(row.keys) ? row.keys.filter((k): k is FileKey => typeof k === "string") : [];
    out.push({ id: row.id, time: row.time, summary: typeof row.summary === "string" ? row.summary : `写入 ${keys.length} 个文件`, keys });
  }
  rt.recentWrites = out;
}

async function persistIndex(rt: StoreRuntime): Promise<void> {
  await writeText(rt, indexPath(rt), JSON.stringify({ schema: "bigcase-undo-index/v1", items: recentWritesOf(rt) }, null, 2));
}

function shouldRecord(rt: StoreRuntime): boolean {
  return !rt.undoMute && (rt.kind === "official-rw" || rt.kind === "sandbox");
}

export async function commitWithUndo(
  rt: StoreRuntime,
  repo: Repo,
  build: BuildBatch,
): Promise<RepoResult<Snapshot>> {
  if (!shouldRecord(rt)) return repo.commit(build);
  let captured: StoredUndo | null = null;
  const res = await repo.commit(async (locked, resolvePurgedPath) => {
    const batch = await build(locked, resolvePurgedPath);
    if (!batch.ok) return batch;
    const files: Record<string, string | null> = {};
    const keys: FileKey[] = [];
    for (const e of batch.value.entries) {
      keys.push(e.key);
      files[e.key] = locked.files[e.key]?.text ?? null;
    }
    // 租约/心跳只写 plugin-status，不进 recentWrites，也不可撤销。
    if (keys.length > 0 && keys.every((k) => k === "pluginStatus")) return batch;
    const id = `undo_${(rt.deps.createId ?? (() => Math.random().toString(36).slice(2, 10)))()}`;
    const time = rt.deps.clock.storageIso(rt.deps.clock.now());
    const root = rt.kind === "sandbox" ? ROOTS.sandbox : ROOTS.readonly;
    const base = root.endsWith("/") ? root : root + "/";
    const journalPath = `${base}actions/${batch.value.journal.day}.jsonl`;
    let journalText = "";
    try { journalText = await rt.files.read(journalPath); } catch { journalText = ""; }
    captured = { id, time, summary: `写入 ${keys.length} 个文件`, keys, files, journal: { day: batch.value.journal.day, text: journalText } };
    return batch;
  });
  if (res.ok && captured) {
    const rec: StoredUndo = captured;
    await writeText(rt, itemPath(rt, rec.id), JSON.stringify(rec));
    rt.recentWrites = [...(rt.recentWrites ?? []), { id: rec.id, time: rec.time, summary: rec.summary, keys: rec.keys }].slice(-20);
    await persistIndex(rt);
  }
  return res;
}

export async function loadStoredUndo(rt: StoreRuntime, id: string): Promise<StoredUndo | null> {
  const list = rt.recentWrites ?? [];
  const last = list[list.length - 1];
  if (!last || last.id !== id) return null;
  const stored = await readJson(rt, itemPath(rt, id));
  if (stored === null || typeof stored !== "object") return null;
  const rec = stored as StoredUndo;
  return { ...last, files: rec.files ?? {}, journal: rec.journal };
}

export async function dropLastUndo(rt: StoreRuntime): Promise<void> {
  rt.recentWrites = (rt.recentWrites ?? []).slice(0, -1);
  await persistIndex(rt);
}
