/** 0.1.0 official-rw：租约、撤销快照、inspect 待修强制只读。只用占位名。 */
import { describe, expect, it } from "vitest";
import { createMemoryStore } from "./testing";
import { hashTree } from "../safe-write/testing";
import { mapSourceKind } from "./contract";
import { ROOTS } from "../repo/contract";
import { bcFiles, NOW_ISO, MINE } from "../../../tests/fixtures/bc";
import type { Store } from "./contract";

const ROOT = ROOTS.readonly.replace(/\/$/, "");
const plugins = { ".obsidian/community-plugins.json": "[]" };

function officialFiles(): Record<string, string> {
  return { ...bcFiles(), ...plugins };
}

const base = {
  vaultName: "Example",
  deviceId: "dev-test",
  nowIso: NOW_ISO,
  displayTimeZone: "America/Sao_Paulo",
  mine: MINE,
};

const rev = (store: Store) => store.query({ view: "options" }).revision;

describe("a010 official-rw / 撤销 / inspect 门闩", () => {
  it("mapSourceKind：所有旧来源和缺省统一映射到 official-rw", () => {
    expect(mapSourceKind("readonly")).toBe("official-rw");
    expect(mapSourceKind(undefined)).toBe("official-rw");
    expect(mapSourceKind("official-ro")).toBe("official-rw");
    expect(mapSourceKind("sandbox")).toBe("official-rw");
    expect(mapSourceKind("official-rw")).toBe("official-rw");
    expect(mapSourceKind("unknown")).toBe("official-rw");
  });

  it("旧只读设置迁移后，任意库仍须先领取写入租约", async () => {
    const { store } = await createMemoryStore(officialFiles(), { ...base, source: "readonly" });
    expect(store.source().kind).toBe("official-rw");
    expect(store.source().writable).toBe(false);
    const applied = await store.apply({ kind: "item.update", ref: { recordId: "recI1" }, expectRevision: rev(store), patch: { note: "x" } });
    expect(applied.ok).toBe(false);
    if (!applied.ok) expect(applied.error.code).toBe("not_writer");
    expect((await store.claimWriter()).ok).toBe(true);
    expect(store.source().writable).toBe(true);
  });

  it("official-rw：claimWriter 不再 read_only_source；写入后 undo 使官方根哈希回到写入前", async () => {
    const init = officialFiles();
    const { store, files } = await createMemoryStore(init, { ...base, source: "official-rw" });
    expect(store.source().kind).toBe("official-rw");
    if (store.source().forceReadonly) {
      expect(store.source().reason).toBe("needs_repair");
      const denied = await store.apply({ kind: "item.update", ref: { recordId: "recI9" }, expectRevision: rev(store), patch: { note: "blocked" } });
      expect(denied.ok).toBe(false);
      if (!denied.ok) expect(denied.error.code).toBe("needs_repair");
      return;
    }
    const claim = await store.claimWriter();
    expect(claim.ok, claim.ok ? "" : claim.error.code).toBe(true);
    expect(store.leaseState().writer).toBe(true);
    const before = await hashTree(files, ROOT);
    const applied = await store.apply({ kind: "item.update", ref: { recordId: "recI1" }, expectRevision: rev(store), patch: { work: "undo-check" } });
    expect(applied.ok, applied.ok ? "" : applied.error.code).toBe(true);
    const recent = store.recentWrites();
    expect(recent.length).toBeGreaterThan(0);
    const last = recent[recent.length - 1]!;
    const mid = await hashTree(files, ROOT);
    expect(Object.keys(mid).some((k) => mid[k] !== before[k])).toBe(true);
    const undone = await store.undoWrite(last.id);
    expect(undone.ok, undone.ok ? "" : undone.error.code).toBe(true);
    const after = await hashTree(files, ROOT);
    expect(after).toEqual(before);
    expect(store.recentWrites().some((w) => w.id === last.id)).toBe(false);
  });

  it("inspect 有待修时强制只读，不自动修，apply 为 needs_repair；claimWriter 仍可领取", async () => {
    const init = officialFiles();
    const trashPath = `${ROOT}/trash.json`;
    const trash = JSON.parse(init[trashPath]!) as { entries: unknown[] };
    trash.entries.push({
      trashId: "trash_conflict_1",
      kind: "item",
      type: "未完事项",
      deletedAt: "2026-01-04T12:00:00.000Z",
      originalIndex: 0,
      itemIds: ["recI1"],
      records: {},
    });
    init[trashPath] = JSON.stringify(trash);
    const { store } = await createMemoryStore(init, { ...base, source: "official-rw" });
    expect(store.source().kind).toBe("official-rw");
    expect(store.source().forceReadonly).toBe(true);
    expect(store.source().reason).toBe("needs_repair");
    expect(store.source().writable).toBe(false);
    expect(store.inspectData().repairCount).toBeGreaterThan(0);
    const applied = await store.apply({ kind: "item.update", ref: { recordId: "recI1" }, expectRevision: rev(store), patch: { work: "blocked" } });
    expect(applied.ok).toBe(false);
    if (!applied.ok) expect(applied.error.code).toBe("needs_repair");
    const claim = await store.claimWriter();
    expect(claim.ok, claim.ok ? "" : claim.error.code).toBe(true);
  });

  it("claimWriter / 心跳不进 recentWrites；一次更新只记一条，旧在前，undo 只收最后一条", async () => {
    const { store } = await createMemoryStore(officialFiles(), { ...base, source: "official-rw" });
    expect(store.source().forceReadonly).toBeFalsy();
    const beforeClaim = store.recentWrites();
    const claim = await store.claimWriter();
    expect(claim.ok, claim.ok ? "" : claim.error.code).toBe(true);
    expect(store.recentWrites()).toEqual(beforeClaim);
    const first = await store.apply({ kind: "item.update", ref: { recordId: "recI1" }, expectRevision: rev(store), patch: { work: "rw-1" } });
    expect(first.ok, first.ok ? "" : first.error.code).toBe(true);
    const afterFirst = store.recentWrites();
    expect(afterFirst).toHaveLength(beforeClaim.length + 1);
    const firstWrite = afterFirst[afterFirst.length - 1]!;
    expect(firstWrite.keys).not.toEqual(["pluginStatus"]);
    expect(firstWrite.keys.includes("pluginStatus")).toBe(false);
    const second = await store.apply({ kind: "item.update", ref: { recordId: "recI1" }, expectRevision: rev(store), patch: { work: "rw-2" } });
    expect(second.ok, second.ok ? "" : second.error.code).toBe(true);
    const afterSecond = store.recentWrites();
    expect(afterSecond).toHaveLength(beforeClaim.length + 2);
    expect(afterSecond[afterSecond.length - 2]!.id).toBe(firstWrite.id);
    const last = afterSecond[afterSecond.length - 1]!;
    expect(last.id).not.toBe(firstWrite.id);
    const rejected = await store.undoWrite(firstWrite.id);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.error.code).toBe("undo_unavailable");
    const undone = await store.undoWrite(last.id);
    expect(undone.ok, undone.ok ? "" : undone.error.code).toBe(true);
    expect(store.recentWrites().map((w) => w.id)).toEqual(afterSecond.slice(0, -1).map((w) => w.id));
  });

});
