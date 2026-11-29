// a-002-26 store 接线（含撤销组合，data-api §1.7）：新 op 走同一 apply（守卫/expectRevision/回滚）；done 视图按设备时区分日；目录未取得写权限时不可写；彻底删除端到端落 _trash。
import { describe, expect, it } from "vitest";
import type { CatalogResult, DoneResult, Store } from "./contract";
import { createMemoryStore, createWriterStore } from "./testing";
import { bcFiles, MINE, NOW_ISO, ROOT } from "../../../tests/fixtures/bc";

const base = { vaultName: "Workflow test", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: MINE };
const PENDING = `${ROOT}/tables/GBOT多维表格-未完事项管理清单.json`;
const rev = (store: Store) => store.query({ view: "options" }).revision;

describe("a-002-26 store wiring", () => {
  it.each([
    { kind: "trash.purge" as const, legacyArchive: false, suffix: "" },
    { kind: "trash.purgeAll" as const, legacyArchive: true, suffix: "-2" },
  ])("$kind：删除条目，返回和记录真实归档路径（旧归档：$legacyArchive）", async ({ kind, legacyArchive, suffix }) => {
    const basePath = "_trash/bigcase-purged-20260105.jsonl";
    const expectedPath = `_trash/bigcase-purged-20260105${suffix}.jsonl`;
    const seed = bcFiles();
    const legacy = '{"trashId":"older-entry"}\n';
    if (legacyArchive) seed[basePath] = legacy;
    const { store, files } = await createWriterStore(seed, base);
    const r0 = rev(store);
    const op = kind === "trash.purge" ? { kind, trashId: "trash_old_1" } : { kind };
    const res = await store.apply({ ...op, expectRevision: r0 });
    expect(res).toMatchObject({ ok: true, revision: r0 + 1, purged: { trashIds: ["trash_old_1"], file: expectedPath } });
    expect(store.query({ view: "trash" }).counts.all).toBe(0);
    expect(JSON.parse((await files.read(expectedPath)).trim())).toMatchObject({ seq: 1, trashId: "trash_old_1" });
    const journal = await files.read(`${ROOT}/actions/2026-01-05.jsonl`);
    expect(JSON.parse(journal.trim().split("\n").pop()!)).toMatchObject({ action: "purge", file: expectedPath });
    if (legacyArchive) expect(await files.read(basePath)).toBe(legacy);
  });
  it("拖动失败（case_required）：revision 不变、不 emit、表不变", async () => {
    const { store, files } = await createWriterStore(bcFiles(), base);
    const before = await files.read(PENDING);
    let events = 0; store.subscribe(() => { events++; });
    const r0 = rev(store);
    const res = await store.apply({ kind: "item.move", ref: { recordId: "recI1" }, to: { caseId: null, primary: "工作", secondary: "乙公司" }, due: "2026-01-09", expectRevision: r0 });
    expect(res).toEqual({ ok: false, error: { code: "case_required", field: "caseId" } });
    expect(rev(store)).toBe(r0);
    expect(events).toBe(0);
    expect(await files.read(PENDING)).toBe(before);
  });
  it("旧 revision → seq_conflict（界面提示刷新）", async () => {
    const { store } = await createWriterStore(bcFiles(), base);
    const res = await store.apply({ kind: "item.postpone", ref: { recordId: "recI2" }, due: "2026-01-10", expectRevision: rev(store) - 1 });
    expect(res).toEqual({ ok: false, error: { code: "seq_conflict" } });
  });
  it("done 视图按 store 设备时区分日（displayTimeZone 圣保罗）", async () => {
    const { store } = await createWriterStore(bcFiles(), base);
    const r = store.query({ view: "done", primary: null, priority: false, who: "all" }) as DoneResult;
    expect(r.days.map((d) => d.day)).toEqual(["2026-01-03", "2026-01-02", "2026-01-01", "2025-10-31"]);
  });
  it("撤销拖动：用返回的 previous 再发一次 item.move → 记录回到原一级/二级/父事项/计划完成时间", async () => {
    const { store, files } = await createWriterStore(bcFiles(), base);
    const recOf = async (id: string) => (JSON.parse(await files.read(PENDING)).records as Record<string, unknown>[]).find((r) => r["record_id"] === id)!;
    const orig = await recOf("recI3");
    const res = await store.apply({ kind: "item.move", ref: { recordId: "recI3" }, to: { caseId: "recC2", primary: "工作", secondary: "重点" }, due: "2026-01-09", expectRevision: rev(store) });
    if (!res.ok || !res.previous) throw new Error(JSON.stringify(res));
    const p = res.previous;
    const back = await store.apply({ kind: "item.move", ref: { recordId: "recI3" }, to: { caseId: p.caseId, primary: p.primary, secondary: p.secondary }, due: p.due, expectRevision: rev(store) });
    expect(back.ok).toBe(true);
    const now = await recOf("recI3");
    for (const k of ["一级标签", "二级标签", "父事项", "计划完成时间"]) expect(now[k]).toEqual(orig[k]);
  });
  it("撤销完成环节：本条 item.uncomplete + 新环节 item.delete（进回收站）", async () => {
    const { store } = await createWriterStore(bcFiles(), base);
    const res = await store.apply({ kind: "item.completeStage", ref: { recordId: "recI1" }, expectRevision: rev(store) });
    if (!res.ok || !res.created?.recordId) throw new Error(JSON.stringify(res));
    const created = res.created.recordId;
    expect((await store.apply({ kind: "item.uncomplete", ref: { recordId: "recI1" }, expectRevision: rev(store) })).ok).toBe(true);
    expect((await store.apply({ kind: "item.delete", ref: { recordId: created }, expectRevision: rev(store) })).ok).toBe(true);
    const all = store.query({ view: "flow", primary: null, priority: false, who: "all", status: "all" });
    expect(all.rows.some((r) => r.recordId === created)).toBe(false);
    expect(store.query({ view: "trash" }).rows.some((r) => (r.itemIds ?? []).includes(created))).toBe(true);
    expect(store.query({ view: "stages", recordId: "recI1" }).rows.find((r) => r.recordId === "recI1")?.status).toBe("进行中");
  });
  it("撤销整体完成：对 affected 逐条 item.uncomplete → 各回原状态（I2 回延期）", async () => {
    const { store } = await createWriterStore(bcFiles(), base);
    const res = await store.apply({ kind: "item.setWhole", ref: { recordId: "recI1" }, status: "完成", expectRevision: rev(store) });
    if (!res.ok || !res.affected) throw new Error(JSON.stringify(res));
    for (const id of res.affected) expect((await store.apply({ kind: "item.uncomplete", ref: { recordId: id }, expectRevision: rev(store) })).ok).toBe(true);
    const st = store.query({ view: "stages", recordId: "recI1" }).rows;
    expect(st.find((r) => r.recordId === "recI2")?.status).toBe("延期");
    expect(st.find((r) => r.recordId === "recI1")?.status).toBe("进行中");
  });
  it("未领取写入权的正式源：目录全部节点 writable=false、deletable=false", async () => {
    const { store } = await createMemoryStore({
      ...bcFiles(), ".obsidian/community-plugins.json": JSON.stringify(["bigcase-manager-three"]),
    }, { ...base, source: "official-rw" });
    expect(store.source()).toMatchObject({ kind: "official-rw", writable: false });
    const r = store.query({ view: "catalog" }) as CatalogResult;
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every((x) => !x.writable && !x.deletable)).toBe(true);
  });
});
