// store 行为：沙盒、撤销完成选状态、删除同批、编号唯一、冲突。全部假数据。
import { describe, expect, it } from "vitest";
import { hashTree } from "../safe-write/testing";
import type { Store } from "./contract";
import { boot } from "../../../tests/acceptance/helpers";
import { ROOT, SANDBOX, IDS, bcFiles } from "../../../tests/fixtures/bc";
import { createCatalogStore } from "../catalog-store/contract";
import { FILES } from "../repo/contract";

const rev = (s: Store) => s.query({ view: "options" }).revision;
const diskStatus = async (files: { read(p: string): Promise<string> }, id: string) => {
  const t = JSON.parse(await files.read(`${SANDBOX}/${FILES.pending.relative}`)) as { records: { record_id: string; 状态?: unknown }[] };
  return t.records.find((r) => r.record_id === id)?.状态;
};
const rowOf = (s: Store, id: string) => s.query({ view: "flow", primary: null, priority: false, who: "all", status: "all" }).rows.find((x) => x.recordId === id);

describe("store 沙盒", () => {
  it("createSandbox 只新增：复制全部 BC/ 文件，正式根不变", async () => {
    const { store, files } = await boot("sandbox");
    const before = await hashTree(files, `${ROOT}/`);
    const r = await store.createSandbox();
    expect(r.ok && r.root).toBe(`${SANDBOX}/`);
    expect(r.ok && r.copied).toBe(Object.keys(before).length);
    expect(await hashTree(files, `${ROOT}/`)).toEqual(before);
    expect(store.source()).toMatchObject({ kind: "sandbox", writable: true, sandboxExists: true });
  });
  it("反例：沙盒已存在时返回 sandbox_exists，不覆盖", async () => {
    const { store, files } = await boot("sandbox");
    await store.createSandbox();
    await files.write(`${SANDBOX}/marker.txt`, "keep");
    const r = await store.createSandbox();
    expect(r.ok ? "ok" : r.error.code).toBe("sandbox_exists");
    expect(await files.read(`${SANDBOX}/marker.txt`)).toBe("keep");
  });
  it("rebuild:true 时旧沙盒挪进 _trash（不删），再重新复制", async () => {
    const { store, files } = await boot("sandbox");
    await store.createSandbox();
    await files.write(`${SANDBOX}/marker.txt`, "keep");
    const r = await store.createSandbox({ rebuild: true });
    expect(r.ok).toBe(true);
    const archived = r.ok ? r.archivedRoot! : "";
    expect(archived).toMatch(/_trash\//);
    expect(await files.read(`${archived.replace(/\/$/, "")}/marker.txt`)).toBe("keep");
    await expect(files.read(`${SANDBOX}/marker.txt`)).rejects.toThrow();
  });
  it("旧只读来源迁移后，未持有租约仍不能改动正式数据", async () => {
    const { store, files } = await boot("official-ro", { ".obsidian/community-plugins.json": "[]" });
    const before = await hashTree(files, ROOT);
    expect(store.source()).toMatchObject({ kind: "official-rw", writable: false });
    const result = await store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: rev(store) });
    expect(result).toMatchObject({ ok: false, error: { code: "not_writer" } });
    expect(await hashTree(files, ROOT)).toEqual(before);
  });
});

describe("store 撤销完成", () => {
  it("老记录没有原状态 → need_restore_status，附可选状态；带 restoreTo 重发成功", async () => {
    const { store, files } = await boot("sandbox");
    await store.createSandbox();
    const r = await store.apply({ kind: "item.uncomplete", ref: { recordId: "recI14" }, expectRevision: rev(store) });
    expect(r.ok).toBe(false);
    if (!r.ok && r.error.code === "need_restore_status") expect(r.error.choices).toEqual(["未开始", "进行中", "延期"]);
    else throw new Error(`应返回 need_restore_status，实际 ${JSON.stringify(r)}`);
    const r2 = await store.apply({ kind: "item.uncomplete", ref: { recordId: "recI14" }, restoreTo: "延期", expectRevision: rev(store) });
    expect(r2.ok).toBe(true);
    // 按新链规则（A）：recI14「税务-老记录」与 recC1 下其余「税务-*」同链且非最新未完成，列表不出；改读沙盒表核对状态
    expect(await diskStatus(files, "recI14")).toEqual(["延期"]);
  });
  it("有 day-marks prev 的照原状态恢复，不问", async () => {
    const { store } = await boot("sandbox");
    await store.createSandbox();
    const r = await store.apply({ kind: "item.uncomplete", ref: { recordId: "recI10" }, expectRevision: rev(store) });
    expect(r.ok).toBe(true);
    expect(rowOf(store, "recI10")?.status).toBe("进行中");
  });
});

describe("store 删除、恢复、编号", () => {
  it("删除：表状态与 trash.json 同一次提交（同一 revision），changed 同时含 pending 与 trash", async () => {
    const { store } = await boot("sandbox");
    await store.createSandbox();
    const r = await store.apply({ kind: "item.delete", ref: { recordId: "recI2" }, expectRevision: rev(store) });
    expect(r.ok && [...r.changed].sort()).toEqual(["actions", "pending", "trash"]);
    expect(rowOf(store, "recI2")).toBeUndefined();
    expect(store.query({ view: "trash" }).rows.some((x) => (x.itemIds ?? []).includes("recI2"))).toBe(true);
  });
  it("删大事项连子事项一起进回收站；恢复时一起回来", async () => {
    const { store } = await boot("sandbox");
    await store.createSandbox();
    const d = await store.apply({ kind: "case.delete", ref: { caseId: IDS.C3 }, expectRevision: rev(store) });
    expect(d.ok).toBe(true);
    expect(rowOf(store, "recI9")).toBeUndefined();
    const t = await store.apply({ kind: "trash.restore", trashId: d.ok ? d.trashId! : "", expectRevision: rev(store) });
    expect(t.ok && t.restored?.cases).toEqual([IDS.C3]);
    expect(rowOf(store, "recI9")?.status).toBe("未开始");
  });
  it("编号只发一份：连发两条子事项不重号，且跳过回收站里已占用的号", async () => {
    const { store } = await boot("sandbox");
    await store.createSandbox();
    const mk = (short: string) => store.apply({ kind: "item.create", expectRevision: rev(store), input: {
      kind: "未完事项", short, work: "编号测试", caseId: IDS.C1, primary: "工作", secondary: "甲公司事项",
      owners: ["成员甲"], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false } });
    // 同大事项同简称会归同一链、「全部」只显最新一条，故两条用不同简称以便都能取到行（A，链规则）
    const a = await mk("税务");
    const b = await mk("社保");
    const no = (r: typeof a) => (r.ok ? rowOf(store, r.created!.recordId!)?.number : null);
    expect([no(a), no(b)]).toEqual(["U-W-00001-009", "U-W-00001-010"]);
  });
  it("反例：未完事项不挂大事项 → case_required；旧 revision → seq_conflict", async () => {
    const { store } = await boot("sandbox");
    await store.createSandbox();
    const r0 = rev(store);
    const bad = await store.apply({ kind: "item.create", expectRevision: r0, input: {
      kind: "未完事项", short: "", work: "没挂", caseId: null, primary: "工作", secondary: "乙公司",
      owners: [], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false } });
    expect(bad.ok ? "ok" : bad.error.code).toBe("case_required");
    await store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: r0 });
    const stale = await store.apply({ kind: "item.complete", ref: { recordId: "recI3" }, expectRevision: r0 });
    expect(stale.ok ? "ok" : stale.error.code).toBe("seq_conflict");
  });

  it("subscribe：apply 成功收到 apply 事件，失败不发，取消后不再收到", async () => {
    const { store } = await boot("sandbox");
    await store.createSandbox();
    const events: { reason: string }[] = [];
    const off = store.subscribe((e) => { events.push({ reason: e.reason }); });
    const r0 = rev(store);
    const bad = await store.apply({ kind: "item.create", expectRevision: r0, input: {
      kind: "未完事项", short: "", work: "没挂", caseId: null, primary: "工作", secondary: "乙公司",
      owners: [], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false } });
    expect(bad.ok).toBe(false);
    expect(events).toEqual([]);
    const ok = await store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: r0 });
    if (ok.ok) {
      expect(events.length).toBe(1);
      expect(events[0]?.reason).toBe("apply");
    }
    off();
    const before = events.length;
    await store.apply({ kind: "item.complete", ref: { recordId: "recI3" }, expectRevision: rev(store) });
    expect(events.length).toBe(before);
  });

  it("options 视图：一级/大事项/人员/颜色来自快照", async () => {
    const { store } = await boot();
    const res = store.query({ view: "options" });
    const files = bcFiles();
    const catalog = createCatalogStore(files[`${ROOT}/categories.json`] ?? null, files[`${ROOT}/catalog.json`] ?? null).read();
    const expectedPrimaries = catalog.nodes.map((n) => n.primary);
    expect(res.options.primaries).toEqual(expectedPrimaries);
    const c1 = res.options.cases.find((c) => c.caseId === IDS.C1);
    expect(c1).toBeDefined();
    expect(Array.isArray(c1?.owners)).toBe(true);
    const names = res.options.people.map((p) => p.name);
    for (const who of ["成员甲", "成员乙", "成员丙", "机器人甲"]) expect(names).toContain(who);
    expect(res.options.primaryColors["工作"]).toBe("work");
  });
});
