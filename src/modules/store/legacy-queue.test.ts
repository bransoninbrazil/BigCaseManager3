import { describe, expect, it, vi } from "vitest";
import { bcFiles, NOW_ISO, ROOT } from "../../../tests/fixtures/bc";
import { createWriterStore } from "./testing";

const table = "GBOT多维表格-未完事项管理清单";
const tablePath = `${ROOT}/tables/${table}.json`;
const queueDir = `${ROOT}/queue/${table}`;
const entryPath = `${queueDir}/4.json`;
const receiptPath = `${queueDir}/done/4.json`;

const create = { op: "create", record_id: "fixture-created", set: { 标题: "新任务", 状态: ["未开始"] } };
const update = { op: "update", record_id: "recI1", expect: { 状态: ["进行中"] }, set: { 状态: ["完成"] } };

function entry(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    schema: "bigcase-queue/v1", table, seq: 4, source: "plugin",
    created_at: NOW_ISO, ops: [create, update], ...overrides,
  }, null, 2);
}

function openFixture(contents: string, queuePath = entryPath) {
  return createWriterStore({ ...bcFiles(), [queuePath]: contents }, { nowIso: NOW_ISO });
}

function parseTable(text: string) {
  return JSON.parse(text) as { seq: number; records: Array<{ record_id: string; 标题: string; 状态: string[] }> };
}

describe("5.0.4 numbered write queue", () => {
  it("commits all operations once and archives the original numbered entry", async () => {
    const contents = entry();
    const { store, files } = await openFixture(contents);
    const before = parseTable(await files.read(tablePath));
    expect((await store.pendingWrites({ source: "plugin" })).items.map(row => row.file)).toContain(entryPath);
    expect((await store.tickBackground()).ok).toBe(true);

    const after = parseTable(await files.read(tablePath));
    expect(after.seq).toBe(before.seq + 1);
    expect(after.records).toHaveLength(before.records.length + 1);
    expect(after.records.find(row => row.record_id === "recI1")?.状态).toEqual(["完成"]);
    expect(after.records.find(row => row.record_id === create.record_id)?.标题).toBe("新任务");
    expect(await files.read(receiptPath)).toBe(contents);
    await expect(files.read(entryPath)).rejects.toThrow();
    expect((await store.pendingWrites({ source: "plugin" })).items.map(row => row.file)).not.toContain(entryPath);
  });

  it("resumes interrupted removal after committing without replaying the operations", async () => {
    const contents = entry();
    const { store, files } = await openFixture(contents);
    if (!files.remove) throw new Error("Expected a removable in-memory file system");
    const remove = files.remove.bind(files);
    let interrupted = false;
    const fault = vi.spyOn(files, "remove").mockImplementation(async path => {
      if (path === entryPath && !interrupted) {
        interrupted = true;
        throw new Error("simulated interruption while removing committed queue entry");
      }
      return remove(path);
    });
    try {
      await store.tickBackground();
    } finally {
      fault.mockRestore();
    }
    expect(interrupted).toBe(true);
    const committed = await files.read(tablePath);
    expect(parseTable(committed).seq).toBe(4);
    expect(parseTable(committed).records.filter(row => row.record_id === create.record_id)).toHaveLength(1);
    expect(await files.read(receiptPath)).toBe(contents);
    expect(await files.read(entryPath)).toBe(contents);
    expect((await store.tickBackground()).ok).toBe(true);
    expect(await files.read(tablePath)).toBe(committed);
    expect(await files.read(receiptPath)).toBe(contents);
    await expect(files.read(entryPath)).rejects.toThrow();
  });

  it("blocks on a receipt read error and processes the entry after I/O recovers", async () => {
    const contents = entry();
    const { store, files } = await openFixture(contents);
    const before = await files.read(tablePath);
    const read = files.read.bind(files);
    const fault = vi.spyOn(files, "read").mockImplementation(async path => {
      if (path === receiptPath) throw Object.assign(new Error("disk I/O error"), { code: "EIO" });
      return read(path);
    });
    try {
      const tick = await store.tickBackground();
      expect(tick.ok && tick.value.queue.blocked).toBe(entryPath);
    } finally {
      fault.mockRestore();
    }
    expect(await files.read(tablePath)).toBe(before);
    expect(await files.read(entryPath)).toBe(contents);
    await expect(files.read(receiptPath)).rejects.toThrow();
    expect((await store.tickBackground()).ok).toBe(true);
    expect(parseTable(await files.read(tablePath)).seq).toBe(4);
    expect(await files.read(receiptPath)).toBe(contents);
  });

  it("rolls back a failed receipt write and can retry the complete batch", async () => {
    const contents = entry();
    const { store, files } = await openFixture(contents);
    const before = await files.read(tablePath);
    const write = files.write.bind(files);
    let injected = false;
    const fault = vi.spyOn(files, "write").mockImplementation(async (path, text) => {
      if (path.startsWith(receiptPath + ".tmp-")) {
        injected = true;
        throw new Error("simulated receipt write failure");
      }
      return write(path, text);
    });
    try {
      const tick = await store.tickBackground();
      expect(tick.ok && tick.value.queue.blocked).toBe(entryPath);
    } finally {
      fault.mockRestore();
    }
    expect(injected).toBe(true);
    expect(await files.read(tablePath)).toBe(before);
    expect(await files.read(entryPath)).toBe(contents);
    await expect(files.read(receiptPath)).rejects.toThrow();
    expect((await store.tickBackground()).ok).toBe(true);
    expect(parseTable(await files.read(tablePath)).seq).toBe(4);
    expect(await files.read(receiptPath)).toBe(contents);
    await expect(files.read(entryPath)).rejects.toThrow();
  });

  it.each([
    ["later operation conflicts", entry({ ops: [create, { ...update, expect: { 状态: ["取消"] } }] }), entryPath],
    ["unrecognized source", entry({ source: "new-service" }), entryPath],
    ["invalid linked record", entry({ ops: [{ ...update, set: { 父事项: [{ id: "" }] } }] }), entryPath],
    ["invalid selection value", entry({ ops: [{ ...update, set: { 负责人: [false] } }] }), entryPath],
    ["malformed JSON", '{"schema":', entryPath],
    ["unsupported operation", entry({ ops: [create, { ...update, op: "delete" }] }), entryPath],
    ["sequence gap", entry({ seq: 5 }), `${queueDir}/5.json`],
    ["sequence and filename disagree", entry({ seq: 9 }), entryPath],
    ["table and folder disagree", entry({ table: "another-table" }), entryPath],
  ])("retains both the original table and queue file when %s", async (_reason, contents, path) => {
    const { store, files } = await openFixture(contents, path);
    const before = await files.read(tablePath);
    await store.tickBackground();
    expect(await files.read(tablePath)).toBe(before);
    expect(await files.read(path)).toBe(contents);
    await expect(files.read(path.replace(queueDir + "/", queueDir + "/done/"))).rejects.toThrow();
  });

  it("shows GBot ownership and preserves its entry during processing and manual disposal", async () => {
    const contents = entry({ source: "gbot" });
    const { store, files } = await openFixture(contents);
    const before = await files.read(tablePath);
    const listed = await store.pendingWrites({ source: "gbot" });
    const row = listed.items.find(item => item.file === entryPath);
    expect(row?.source).toBe("gbot");
    expect((await store.discardPluginQueue(row!.id)).ok).toBe(false);
    expect((await store.discardPluginQueue(table, entryPath)).ok).toBe(false);
    await store.tickBackground();
    expect(await files.read(tablePath)).toBe(before);
    expect(await files.read(entryPath)).toBe(contents);
    await expect(files.read(receiptPath)).rejects.toThrow();
  });
});
