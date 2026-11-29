import type { Batch, BuildBatch, RepoDeps, RepoResult, Snapshot } from "../contract";
import type { SafeWriteV2, TransactionPort } from "../../safe-write/contract";
import { FILES, ROOTS, SANDBOX_DIRS, purgedPathOf, sandboxArchiveOf } from "./files";
import { load, readText } from "./load";
import { readSeqOf, toRepoCode } from "./read-seq";
import { createTimezone } from "../../timezone/contract";
import type { TimezonePort } from "../../timezone/contract";

type ArchiveLookup = (day: string) => ReturnType<typeof pickPurgedFile>;

export type SandboxResult = RepoResult<{ root: string; copied: number; archivedRoot?: string }>;

function joinRoot(root: string, relative: string): string {
  const base = root.endsWith("/") ? root : root + "/";
  return base + relative;
}

function trimSlash(path: string): string {
  return path.replace(/\/$/, "");
}

function sameSeq(a: number | null | undefined, b: number | null | undefined): boolean {
  return (a ?? null) === (b ?? null);
}

function checkEntries(batch: Batch, locked: Snapshot): RepoResult<Batch> {
  // 审合时改（A）：day 用于拼路径，拒绝路径穿越；不可借 journal 写出沙盒
  if (!/^\d{4}-\d{2}-\d{2}$/.test(batch.journal.day)) return { ok: false, code: "io_failed" };
  for (const entry of batch.entries) {
    const desc = FILES[entry.key];
    if (desc === undefined || desc.writable !== true) return { ok: false, code: "io_failed" };
    if (desc.sequenced !== false && !sameSeq(entry.expectSeq, locked.seq[entry.key])) return { ok: false, code: "seq_conflict" };
  }
  return { ok: true, value: batch };
}

function toSwEntries(root: string, batch: Batch): { path: string; expectSeq: number | null; text: string }[] {
  return batch.entries.map((entry) => {
    const desc = FILES[entry.key]!;
    return { path: joinRoot(root, desc.relative), expectSeq: entry.expectSeq, text: entry.text };
  });
}

interface PurgedEntry {
  path: string;
  expectSeq: number | null;
  text: string;
}

async function purgedEntries(
  lookup: ArchiveLookup,
  appends: readonly { target: "purged"; day: string; rows: readonly Record<string, unknown>[] }[],
): Promise<RepoResult<readonly PurgedEntry[]>> {
  const out: PurgedEntry[] = [];
  for (const append of appends) {
    if (append.target !== "purged") return { ok: false, code: "io_failed" };
    const picked = await lookup(append.day);
    if (!picked.ok) return picked;
    const { path, existing, seq } = picked.value;
    const lines = append.rows.map((row, i) => JSON.stringify({ ...row, seq: seq + i + 1 }));
    const prefix = existing === null || existing === "" ? "" : existing.endsWith("\n") ? existing : `${existing}\n`;
    out.push({ path, expectSeq: seq === 0 ? null : seq, text: `${prefix}${lines.join("\n")}\n` });
  }
  return { ok: true, value: out };
}

async function pickPurgedFile(
  tx: TransactionPort,
  base: string,
): Promise<RepoResult<{ path: string; existing: string | null; seq: number }>> {
  for (let n = 1; n <= 100; n += 1) {
    const path = n === 1 ? base : base.replace(/\.jsonl$/, `-${n}.jsonl`);
    const existing = await tx.read(path);
    if (existing === null || existing === "") return { ok: true, value: { path, existing, seq: 0 } };
    const seq = readSeqOf(path, existing);
    if (seq !== null) return { ok: true, value: { path, existing, seq } };
  }
  return { ok: false, code: "io_failed" };
}


async function peopleArchiveEntries(
  appends: NonNullable<Batch["appends"]>,
): Promise<RepoResult<readonly PurgedEntry[]>> {
  const out: PurgedEntry[] = [];
  for (const append of appends) {
    if (append.target !== "people_archive") continue;
    const dir = `${SANDBOX_DIRS.trashDir}/bcm2-people-${append.stamp}`;
    for (const f of append.files) {
      if (f.name.includes("..") || f.name.includes("/") || f.name.includes("\\")) return { ok: false, code: "io_failed" };
      out.push({ path: `${dir}/${f.name}`, expectSeq: null, text: f.text });
    }
  }
  return { ok: true, value: out };
}


async function receiptsEntries(
  deps: RepoDeps,
  tx: TransactionPort,
  appends: readonly { target: "orders_receipts"; day: string; rows: readonly Record<string, unknown>[] }[],
): Promise<RepoResult<readonly PurgedEntry[]>> {
  const out: PurgedEntry[] = [];
  for (const append of appends) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(append.day)) return { ok: false, code: "io_failed" };
    const path = joinRoot(deps.root, `orders-receipts/${append.day}.jsonl`);
    const existing = await tx.read(path);
    const text = existing ?? "";
    const seq = text === "" ? 0 : (readSeqOf(path, text) ?? 0);
    const lines = append.rows.map((row, i) => JSON.stringify({ ...row, seq: seq + i + 1 }));
    const prefix = text === "" ? "" : text.endsWith("\n") ? text : `${text}\n`;
    out.push({ path, expectSeq: seq === 0 ? null : seq, text: `${prefix}${lines.join("\n")}\n` });
  }
  return { ok: true, value: out };
}

async function applyBatch(deps: RepoDeps, tx: TransactionPort, batch: Batch, lookup: ArchiveLookup): Promise<RepoResult<Snapshot>> {
  const journalPath = joinRoot(deps.root, `actions/${batch.journal.day}.jsonl`);
  const journal = { path: journalPath, line: batch.journal.replace === true ? "" : batch.journal.line };
  const entries = toSwEntries(deps.root, batch);
  const appends = batch.appends;
  let all: readonly { path: string; expectSeq: number | null; text: string }[] = entries;
  if (batch.queueDone) {
    const { table, seq, text } = batch.queueDone;
    const entry = batch.entries.find((e) => e.key === table);
    if (!entry || !Number.isSafeInteger(seq) || seq < 1 || entry.expectSeq !== seq - 1) return { ok: false, code: "seq_conflict" };
    const folder = FILES[table].relative.slice("tables/".length, -".json".length);
    const source = joinRoot(deps.root, `queue/${folder}/${seq}.json`);
    if (await tx.read(source) !== text) return { ok: false, code: "seq_conflict" };
    const done = joinRoot(deps.root, `queue/${folder}/done/${seq}.json`);
    const receipt = await readText(deps.files, done);
    if (receipt.kind === "io") return { ok: false, code: "io_failed" };
    if (receipt.kind === "ok") return { ok: false, code: "seq_conflict" };
    all = [...all, { path: done, expectSeq: null, text }];
  }
  if (batch.journal.replace === true) {
    const existing = await tx.read(journalPath);
    const seq = existing === null || existing === "" ? null : readSeqOf(journalPath, existing);
    all = [...all, { path: journalPath, expectSeq: seq, text: batch.journal.line }];
  }
  if (appends !== undefined && appends.length > 0) {
    if (appends.some((a) => a.target !== "purged" && a.target !== "people_archive" && a.target !== "orders_receipts")) return { ok: false, code: "io_failed" };
    const purgedOnly = appends.filter((a): a is Extract<typeof a, { target: "purged" }> => a.target === "purged");
    if (purgedOnly.length > 0) {
      const purged = await purgedEntries(lookup, purgedOnly);
      if (!purged.ok) return purged;
      all = [...all, ...purged.value];
    }
    const archived = await peopleArchiveEntries(appends);
    if (!archived.ok) return archived;
    all = [...all, ...archived.value];
    const receiptsOnly = appends.filter((a): a is Extract<typeof a, { target: "orders_receipts" }> => a.target === "orders_receipts");
    if (receiptsOnly.length > 0) {
      const rec = await receiptsEntries(deps, tx, receiptsOnly);
      if (!rec.ok) return rec;
      all = [...all, ...rec.value];
    }
  }
  const outcome = await tx.batch(all, journal);
  const snap = await load(deps.files, deps.root);
  if (!snap.ok) return snap;
  return { ok: true, value: snap.value, warnings: outcome.warnings };
}

async function runCommit(deps: RepoDeps, safeWrite: SafeWriteV2, build: BuildBatch): Promise<RepoResult<Snapshot>> {
  return safeWrite.transaction(deps.root, async (tx) => {
    const locked = await load(deps.files, deps.root);
    if (!locked.ok) return locked;
    const archives = new Map<string, ReturnType<typeof pickPurgedFile>>();
    const lookup: ArchiveLookup = (day) => {
      if (!/^\d{8}$/.test(day)) return Promise.resolve({ ok: false, code: "io_failed" });
      const cached = archives.get(day);
      if (cached) return cached;
      const picked = pickPurgedFile(tx, purgedPathOf(deps.root, day));
      archives.set(day, picked);
      return picked;
    };
    const built = await build(locked.value, async (day) => {
      const picked = await lookup(day);
      return picked.ok ? { ok: true, value: picked.value.path } : picked;
    });
    if (!built.ok) return built;
    const checked = checkEntries(built.value, locked.value);
    if (!checked.ok) return checked;
    return applyBatch(deps, tx, checked.value, lookup);
  });
}

/** 写路径：锁内重读 seq、调用 build、经 safe-write 事务写表与 journal。 */
export async function commit(deps: RepoDeps, build: BuildBatch): Promise<RepoResult<Snapshot>> {
  // official-rw 可写正式根；沙盒仍写 sandbox 根。writable=false 一律拒。
  const root = trimSlash(deps.root);
  const allowed = root === trimSlash(ROOTS.sandbox) || root === trimSlash(ROOTS.readonly);
  if (!deps.writable || !allowed) return { ok: false, code: "read_only_source" };
  if (deps.safeWrite === null) return { ok: false, code: "safe_write_unavailable" };
  try {
    return await runCommit(deps, deps.safeWrite, build);
  } catch (thrown) {
    // 审合时改（A）：sandbox_exists 原样透出（审合拍板），不再折成 io_failed
    return { ok: false, code: toRepoCode(thrown) };
  }
}

/** 审合时改（A）：不用 Intl 直算；经 TimezonePort.storageIso 取 +08:00 墙钟 → YYYYMMDD-HHmmss。 */
function stamp(clock: TimezonePort): string {
  const iso = clock.storageIso(clock.now());
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(iso);
  if (m === null) throw { code: "io_failed", message: `storageIso 格式不符: ${iso}` };
  return `${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}${m[6]}`;
}

/** 沙盒：复制只读源到 <沙盒根>/data/（存在性只判 data/），rebuild 时旧 data/ 归档到 <沙盒根>/_trash/data-<时间戳>。 */
export async function createSandbox(deps: RepoDeps, options?: { rebuild?: boolean }): Promise<SandboxResult> {
  if (deps.safeWrite === null) return { ok: false, code: "safe_write_unavailable" };
  const rebuild = options?.rebuild === true;
  const source = trimSlash(ROOTS.readonly);
  const target = trimSlash(ROOTS.sandbox);
  try {
    // 审合 19:17：旧 data/ 归档到 <沙盒根>/_trash/data-<时间戳>，全部写入都在沙盒内
    const archiveTo = sandboxArchiveOf(stamp(deps.clock ?? createTimezone()));
    // 审合时改（A）：锁键用沙盒根，与沙盒上的 commit 互斥
    const copied = await deps.safeWrite.transaction(ROOTS.sandbox, (tx) =>
      tx.copyTreeExclusive(source, target, { rebuild, archiveTo }),
    );
    const value: { root: string; copied: number; archivedRoot?: string } = { root: ROOTS.sandbox, copied };
    if (rebuild) value.archivedRoot = archiveTo;
    return { ok: true, value };
  } catch (thrown) {
    return { ok: false, code: toRepoCode(thrown) };
  }
}
