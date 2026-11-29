import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createMemoryStore } from "./testing";
import type { PeoplePageResult } from "./contract";
import { bcFiles, NOW_ISO, MINE, ROOT } from "../../../tests/fixtures/bc";
import { SANDBOX_DIRS } from "../repo/contract";
import { parseTableFile, readTrash504, readActionLines504 } from "../../../tests/compat/v504/parse";

const initialFiles = () => {
  const init = bcFiles();
  init[".obsidian/community-plugins.json"] = "[]";
  const people = JSON.parse(init[`${ROOT}/people.json`]!) as { people: Record<string, unknown>[] };
  people.people.push({ id: "p_jia", name: "负责人甲", aliases: ["甲"], active: true });
  people.people.push({ id: "p_yi", name: "负责人乙", aliases: ["乙"], active: true });
  init[`${ROOT}/people.json`] = JSON.stringify(people, null, 2);
  init[`${ROOT}/bots-seed.json`] = JSON.stringify({ bots: [{ botId: "cli_placeholder_1", name: "机器人甲" }] });
  init[`${ROOT}/tables/GBOT多维表格-下属飞书身份映射-工程.json`] = JSON.stringify({
    people: [{ name: "负责人甲", feishu_label: "甲飞书", feishu_id: "fs_placeholder_1", aliases: ["甲"] }],
  });
  init[`${ROOT}/people-sync/receipts-2026-01-04.jsonl`] = `${JSON.stringify({ log_id: "act-pending-1", status: "pending", ts: "2026-01-04T12:00:00+08:00", note: "" })}\n`;
  init[`${ROOT}/people-sync/receipts-2026-01-05.jsonl`] = `${JSON.stringify({ log_id: "act-done-1", status: "applied", ts: "2026-01-05T12:00:00+08:00" })}\n`;
  return init;
};
const base = { vaultName: "Example", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: MINE, source: "official-rw" as const };
async function writableStore(files = initialFiles()) {
  const result = await createMemoryStore(files, base);
  expect((await result.store.claimWriter()).ok).toBe(true);
  return result;
}
const rev = (store: Awaited<ReturnType<typeof createMemoryStore>>["store"]) => store.query({ view: "options" }).revision;
const page = (store: Awaited<ReturnType<typeof createMemoryStore>>["store"]) => store.query({ view: "people" }) as PeoplePageResult;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("a007 人员页写入与解析", () => {
  it("query people 只读，load/reload/再查询不写 people-local；scanDiff 才写日志", async () => {
    const files = initialFiles();
    const { store, files: port } = await writableStore(files);
    expect(page(store).missing).toBe(false);
    expect(page(store).rows.some((r) => r.name === "机器人甲" || r.id === "cli_placeholder_1")).toBe(true);
    const jia = page(store).rows.find((r) => r.name === "负责人甲");
    expect(jia?.displayName).toBe("甲飞书");
    expect(jia?.hasFeishuId).toBe(true);
    expect(JSON.stringify(jia)).not.toMatch(/fs_placeholder_1/);
    const localPath = `${ROOT}/people-local.json`;
    await expect(port.read(localPath)).rejects.toBeTruthy();
    await store.reload();
    await expect(port.read(localPath)).rejects.toBeTruthy();
    page(store);
    await expect(port.read(localPath)).rejects.toBeTruthy();
    const scanned = await store.apply({ kind: "people.scanDiff", expectRevision: rev(store) });
    expect(scanned.ok).toBe(true);
    const local = await port.read(localPath);
    expect(local.includes("last_scan")).toBe(true);
  });

  it("增改删分组只写 people-local；people.json / 身份映射 / bots-seed 哈希不变", async () => {
    const { store, files } = await writableStore();
    const paths = {
      people: `${ROOT}/people.json`,
      identity: `${ROOT}/tables/GBOT多维表格-下属飞书身份映射-工程.json`,
      seed: `${ROOT}/bots-seed.json`,
    };
    const before = {
      people: sha(await files.read(paths.people)),
      identity: sha(await files.read(paths.identity)),
      seed: sha(await files.read(paths.seed)),
    };
    const created = await store.apply({ kind: "people.create", expectRevision: rev(store), name: "路人丙", aliases: ["丙"] });
    expect(created.ok).toBe(true);
    const row = page(store).rows.find((r) => r.name === "路人丙");
    expect(row?.pending).toBe(true);
    expect(row?.id.startsWith("pending:")).toBe(true);
    const renamed = await store.apply({ kind: "people.update", expectRevision: rev(store), personId: row!.id, name: "路人丁" });
    expect(renamed.ok).toBe(true);
    const grp = await store.apply({ kind: "people.groupCreate", expectRevision: rev(store), name: "甲组", memberIds: [row!.id] });
    expect(grp.ok).toBe(true);
    const group = page(store).groups.find((g) => g.name === "甲组");
    const updated = await store.apply({ kind: "people.groupUpdate", expectRevision: rev(store), groupId: group!.id, name: "乙组" });
    expect(updated.ok).toBe(true);
    const delG = await store.apply({ kind: "people.groupDelete", expectRevision: rev(store), groupId: group!.id });
    expect(delG.ok).toBe(true);
    const deleted = await store.apply({ kind: "people.delete", expectRevision: rev(store), personId: row!.id });
    expect(deleted.ok).toBe(true);
    expect(page(store).rows.some((r) => r.id === row!.id)).toBe(false);
    const trash = store.query({ view: "trash" });
    const entry = trash.rows.find((r) => r.kind === "person");
    expect(entry).toBeTruthy();
    const restored = await store.apply({ kind: "trash.restore", trashId: entry!.trashId, expectRevision: rev(store) });
    expect(restored.ok).toBe(true);
    expect(page(store).rows.some((r) => r.id === row!.id)).toBe(true);
    expect(sha(await files.read(paths.people))).toBe(before.people);
    expect(sha(await files.read(paths.identity))).toBe(before.identity);
    expect(sha(await files.read(paths.seed))).toBe(before.seed);
    const local = await files.read(`${ROOT}/people-local.json`);
    expect(local.includes("路人丁") || local.includes("路人丙")).toBe(true);
    const trashText = await files.read(`${ROOT}/trash.json`);
    const trashParsed = readTrash504(trashText);
    expect(trashParsed).toBe(true);
    const names = await files.list(SANDBOX_DIRS.trashDir);
    const archive = names.find((n) => n.includes("bcm2-people-"));
    expect(archive).toBeTruthy();
  });

  it("非人名拒绝；只读模式拒写；people.json 缺失时可以新建本地人员", async () => {
    const { store } = await writableStore();
    const bad = await store.apply({ kind: "people.create", expectRevision: rev(store), name: "示例财务" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("not_a_person");
    const roFiles = initialFiles();
    const { store: ro } = await createMemoryStore(roFiles, { ...base, source: "readonly" });
    const denied = await ro.apply({ kind: "people.create", expectRevision: ro.query({ view: "options" }).revision, name: "路人丙" });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe("not_writer");
    const missing = initialFiles();
    delete missing[`${ROOT}/people.json`];
    const { store: m } = await writableStore(missing);
    expect(page(m).missing).toBe(true);
    const first = await m.apply({ kind: "people.create", expectRevision: rev(m), name: "路人丙" });
    expect(first.ok).toBe(true);
    expect(page(m).rows.map((row) => row.name)).toContain("路人丙");
  });

  it("待飞书确认来自全部 receipts-*.jsonl；5.0.4 能读新写的 pending/trash/日志", async () => {
    const { store, files } = await writableStore();
    const created = await store.apply({ kind: "people.create", expectRevision: rev(store), name: "路人戊" });
    expect(created.ok).toBe(true);
    const pendingText = await files.read(`${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`);
    expect(parseTableFile(pendingText, "pending.json").ok).toBe(true);
    const actionsPath = `${ROOT}/actions/2026-01-05.jsonl`;
    const lines = await files.read(actionsPath);
    const parsed = readActionLines504(lines);
    expect(parsed).toBe(true);
    expect(lines.includes("\"table\":\"people\"") || lines.includes("add_person")).toBe(true);
    expect(lines.includes("log_id")).toBe(true);
    const trashText = await files.read(`${ROOT}/trash.json`);
    expect(readTrash504(trashText)).toBe(true);
  });
});
