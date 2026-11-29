import type { FileKey, FilesTable, LoadedFile, RepoResult, RevisionVector, Snapshot } from "../contract";
import type { FilePort } from "../../safe-write/contract";
import { FILES } from "./files";
import { readSeqOf } from "./read-seq"; // 审合时改（A）：seq 口径不另写一份

type Warning = Snapshot["warnings"][number];

function joinRoot(root: string, relative: string): string {
  const base = root.endsWith("/") ? root : root + "/";
  return base + relative;
}

function isDirKey(relative: string): boolean {
  return relative.endsWith("/");
}

type ReadOutcome = { kind: "ok"; text: string } | { kind: "missing" } | { kind: "io" };

function errorMessage(thrown: unknown): string {
  if (thrown instanceof Error) return thrown.message;
  if (thrown !== null && typeof thrown === "object" && "message" in thrown) {
    return String((thrown as { message?: unknown }).message);
  }
  return String(thrown);
}

function isNotExistError(thrown: unknown): boolean {
  const code = typeof thrown === "object" && thrown !== null ? (thrown as { code?: unknown }).code : undefined;
  // 审合时改（A）：code 优先；有明确其它 code 不再用 message 覆盖它
  if (typeof code === "string") return code === "ENOENT" || code === "ENOTDIR";
  const lower = errorMessage(thrown).toLowerCase();
  return lower.includes("enoent") || lower.includes("不存在") || lower.includes("not exist") || lower.includes("not found");
}

function parentOf(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx <= 0 ? "." : path.slice(0, idx);
}

function baseOf(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx < 0 ? path : path.slice(idx + 1);
}

async function classifyByParent(files: FilePort, path: string): Promise<ReadOutcome> {
  const base = baseOf(path);
  try {
    const names = await files.list(parentOf(path));
    const present = names.some((name) => name === path || name === base || name.endsWith(`/${base}`));
    return present ? { kind: "io" } : { kind: "missing" };
  } catch (listErr) {
    return isNotExistError(listErr) ? { kind: "missing" } : { kind: "io" };
  }
}

export async function readText(files: FilePort, path: string): Promise<ReadOutcome> {
  try {
    return { kind: "ok", text: await files.read(path) };
  } catch (thrown) {
    if (isNotExistError(thrown)) return { kind: "missing" };
    // 审合时改（A）：明确 EACCES/EIO 等 code 必须 io_failed，不能因父目录没列出目标降格成 missing
    const code = typeof thrown === "object" && thrown !== null ? (thrown as { code?: unknown }).code : undefined;
    if (typeof code === "string") return { kind: "io" };
    return classifyByParent(files, path);
  }
}

async function loadDir(files: FilePort, root: string, key: FileKey, relative: string): Promise<{ file: LoadedFile; seq: number | null; io: boolean }> {
  const dirPath = joinRoot(root, relative);
  let names: readonly string[] = [];
  try {
    names = await files.list(dirPath);
  } catch (thrown) {
    // 审合时改（A）：list 的非缺失错误不吞掉（否则坏 actions 目录会假装空）
    if (!isNotExistError(thrown)) return { file: { key, text: null, seq: null }, seq: null, io: true };
  }
  const jsonl = names.filter((n) => n.endsWith(".jsonl")).sort();
  const last = jsonl[jsonl.length - 1];
  if (last === undefined) return { file: { key, text: null, seq: null }, seq: null, io: false };
  const prefix = dirPath.endsWith("/") ? dirPath : `${dirPath}/`;
  const path = last.startsWith(prefix) || last.startsWith(dirPath) ? last : `${prefix}${last}`;
  const outcome = await readText(files, path);
  if (outcome.kind === "io") return { file: { key, text: null, seq: null }, seq: null, io: true };
  if (outcome.kind === "missing") return { file: { key, text: null, seq: null }, seq: null, io: false };
  const seq = readSeqOf(path, outcome.text);
  return { file: { key, text: null, seq }, seq, io: false };
}


/** 0.0.7：把 people-sync/receipts-*.jsonl 全部拼进 text，供人员页读「待飞书确认」。 */
async function loadReceipts(files: FilePort, root: string, key: FileKey, relative: string): Promise<{ file: LoadedFile; seq: number | null; io: boolean }> {
  const dirPath = joinRoot(root, relative);
  let names: readonly string[] = [];
  try {
    names = await files.list(dirPath);
  } catch (thrown) {
    if (!isNotExistError(thrown)) return { file: { key, text: null, seq: null }, seq: null, io: true };
    return { file: { key, text: null, seq: null }, seq: null, io: false };
  }
  const jsonl = names.filter((n) => {
    const base = n.split("/").pop() ?? n;
    return /^receipts-\d{4}-\d{2}-\d{2}\.jsonl$/.test(base);
  }).sort();
  if (jsonl.length === 0) return { file: { key, text: null, seq: null }, seq: null, io: false };
  const prefix = dirPath.endsWith("/") ? dirPath : `${dirPath}/`;
  const parts: string[] = [];
  for (const n of jsonl) {
    const path = n.startsWith(prefix) || n.startsWith(dirPath) ? n : `${prefix}${n.split("/").pop()}`;
    const outcome = await readText(files, path);
    if (outcome.kind === "io") return { file: { key, text: null, seq: null }, seq: null, io: true };
    if (outcome.kind === "missing") continue;
    parts.push(outcome.text.endsWith("\n") ? outcome.text : `${outcome.text}\n`);
  }
  return { file: { key, text: parts.join(""), seq: null }, seq: null, io: false };
}

async function loadOne(files: FilePort, root: string, key: FileKey, table: FilesTable): Promise<{ file: LoadedFile; seq: number | null; warning: Warning | null; io: boolean }> {
  const desc = table[key];
  if (isDirKey(desc.relative)) {
    if (key === "peopleReceipts") {
      const dir = await loadReceipts(files, root, key, desc.relative);
      return { file: dir.file, seq: dir.seq, warning: null, io: dir.io };
    }
    const dir = await loadDir(files, root, key, desc.relative);
    return { file: dir.file, seq: dir.seq, warning: null, io: dir.io };
  }
  const filePath = joinRoot(root, desc.relative);
  const outcome = await readText(files, filePath);
  if (outcome.kind === "io") {
    return { file: { key, text: null, seq: null }, seq: null, warning: null, io: true };
  }
  if (outcome.kind === "missing") {
    const optional = key === "identityJson";
    return { file: { key, text: null, seq: null }, seq: null, warning: optional ? null : { code: "missing_file", key }, io: false };
  }
  if (!desc.sequenced) {
    return { file: { key, text: outcome.text, seq: null }, seq: null, warning: null, io: false };
  }
  const seq = readSeqOf(filePath, outcome.text);
  if (seq === null) {
    return { file: { key, text: outcome.text, seq: null }, seq: null, warning: { code: "parse_failed", key }, io: false };
  }
  return { file: { key, text: outcome.text, seq }, seq, warning: null, io: false };
}

export async function load(files: FilePort, root: string): Promise<RepoResult<Snapshot>> {
  const loaded: Partial<Record<FileKey, LoadedFile>> = {};
  const seq: Partial<Record<FileKey, number | null>> = {};
  const warnings: Warning[] = [];
  const keys = Object.keys(FILES) as FileKey[];
  for (const key of keys) {
    const result = await loadOne(files, root, key, FILES);
    if (result.io) return { ok: false, code: "io_failed" };
    loaded[key] = result.file;
    seq[key] = result.seq;
    if (result.warning !== null) warnings.push(result.warning);
  }
  const value: Snapshot = { files: loaded, seq: seq as RevisionVector, warnings };
  return { ok: true, value };
}
