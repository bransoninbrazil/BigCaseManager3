/** 由 scripts/rw-undo-check.mjs 触发：把脱敏夹具写到 /tmp，磁盘 FilePort 上写入→撤销后官方根哈希一致。 */
import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync, readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { createHash } from "node:crypto";
import { createStore } from "./contract";
import { createTimezone } from "../timezone/contract";
import { loadXlsxFromModule, loadOpsFromModule } from "./testing";
import { memorySafeWriteV2 } from "../safe-write/testing";
import { recoverBatches } from "../safe-write/contract";
import { readSeqOf } from "../repo/contract";
import { hashTree } from "../safe-write/testing";
import { ROOTS } from "../repo/contract";
import { bcFiles, NOW_ISO, MINE } from "../../../tests/fixtures/bc";
import type { FilePort } from "../safe-write/contract";
import type { Store } from "./contract";

const DEST = process.env.BCM2_RW_UNDO_ROOT ?? "/tmp/bcm2-rw-undo-check";
const ROOT = ROOTS.readonly.replace(/\/$/, "");

function nodeFiles(root: string): FilePort {
  const full = (p: string) => join(root, p);
  return {
    async list(folder: string): Promise<string[]> {
      const dir = full(folder);
      if (!existsSync(dir)) return [];
      return readdirSync(dir).map((n) => `${folder.replace(/\/$/, "")}/${n}`);
    },
    async read(p: string): Promise<string> { return readFileSync(full(p), "utf8"); },
    async write(p: string, data: string): Promise<void> {
      mkdirSync(dirname(full(p)), { recursive: true });
      writeFileSync(full(p), data);
    },
    async mkdir(folder: string): Promise<void> { mkdirSync(full(folder), { recursive: true }); },
    async rename(from, to): Promise<void> {
      const { renameSync } = await import("node:fs");
      mkdirSync(dirname(full(to)), { recursive: true });
      renameSync(full(from), full(to));
    },
    async remove(p: string): Promise<void> {
      const { unlinkSync, rmSync } = await import("node:fs");
      const target = full(p);
      if (!existsSync(target)) return;
      const st = statSync(target);
      if (st.isDirectory()) rmSync(target, { recursive: true, force: true });
      else unlinkSync(target);
    },
    async stat(p: string) { return { mtimeMs: statSync(full(p)).mtimeMs }; },
  };
}

function officialHash(root: string): string {
  const dir = join(root, ROOT);
  const rows: string[] = [];
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) {
        const rel = relative(dir, p).split("\\").join("/");
        rows.push(`${createHash("sha256").update(readFileSync(p)).digest("hex")}  ${rel}`);
      }
    }
  };
  walk(dir);
  return createHash("sha256").update(rows.join("\n") + "\n").digest("hex");
}

describe("rw-undo-check 脱敏夹具副本", () => {
  it("复制到 /tmp 后写入再撤销，官方根清单哈希回到写入前", async () => {
    mkdirSync(DEST, { recursive: true });
    const files: Record<string, string> = { ...bcFiles(), ".obsidian/community-plugins.json": "[]" };
    for (const [rel, text] of Object.entries(files)) {
      const p = join(DEST, rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, text);
    }
    const port = nodeFiles(DEST);
    const clock = createTimezone({ now: () => new Date(NOW_ISO), deviceTimeZone: "America/Sao_Paulo" });
    const store: Store = await createStore({
      files: port,
      vaultName: "TestVault",
      deviceId: "dev-test",
      clock,
      mine: MINE,
      initialSource: "official-rw",
      safeWrite: memorySafeWriteV2(port, { readSeq: readSeqOf }),
      recover: recoverBatches,
      loadXlsx: loadXlsxFromModule,
      loadOps: loadOpsFromModule,
    });
    expect(store.source().kind).toBe("official-rw");
    expect(store.source().forceReadonly, "开局不应强制只读，否则本脚本无法验收写入→撤销").toBeFalsy();
    const claimed = await store.claimWriter();
    expect(claimed.ok, claimed.ok ? "" : claimed.error.code).toBe(true);
    const before = officialHash(DEST);
    const memBefore = await hashTree(port, ROOT);
    const applied = await store.apply({
      kind: "item.update",
      ref: { recordId: "recI1" },
      expectRevision: store.query({ view: "options" }).revision,
      patch: { work: "rw-undo-script" },
    });
    expect(applied.ok, applied.ok ? "" : applied.error.code).toBe(true);
    const recent = store.recentWrites();
    expect(recent.length).toBeGreaterThan(0);
    const undone = await store.undoWrite(recent[recent.length - 1]!.id);
    expect(undone.ok, undone.ok ? "" : undone.error.code).toBe(true);
    expect(officialHash(DEST)).toBe(before);
    expect(await hashTree(port, ROOT)).toEqual(memBefore);
  });
});
