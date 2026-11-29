import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
it("item-ops 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

// ---- a-001-04 item-ops（A 自写，审合批准用自身用量）：按任务单断言，夹具 bc.ts、假名 ----
import { describe } from "vitest";
import type { Op } from "../store/contract";
import type { FilePort, SafeWriteV2 } from "../safe-write/contract";
import type { Batch, DiskRecord, Snapshot } from "../repo/contract";
import type { PlanOutcome } from "./impl/plan-shared";
import { allocateNumber, createItemOps } from "./contract";
import { planOperation } from "./impl/plan";
import { createRepo, readSeqOf, ROOTS, SANDBOX_DIRS } from "../repo/contract";
import { createSafeWriteV2 } from "../safe-write/contract";
import { hashTree, memoryFiles, memorySafeWriteV2 } from "../safe-write/testing";
import { createTimezone } from "../timezone/contract";
import { bcFiles, IDS, NOW_ISO, SANDBOX } from "../../../tests/fixtures/bc";

const clock = createTimezone({ now: () => new Date(NOW_ISO), deviceTimeZone: "America/Sao_Paulo" });
const idsFrom = () => { let n = 0; return { createId: () => `recNew${++n}` }; };
const PENDING = `${SANDBOX}/tables/GBOT多维表格-未完事项管理清单.json`;

async function world(sw?: (files: FilePort) => SafeWriteV2, wrapFiles?: (f: FilePort) => FilePort) {
  const raw = memoryFiles(bcFiles(SANDBOX));
  const files = wrapFiles ? wrapFiles(raw) : raw;
  const safeWrite = sw ? sw(files) : memorySafeWriteV2(files, { readSeq: readSeqOf });
  const repo = createRepo({ files, root: ROOTS.sandbox, writable: true, safeWrite, clock });
  const snap = await repo.load();
  if (!snap.ok) throw new Error("夹具读不出");
  return { files: raw, repo, snap: snap.value };
}
const plan = (op: Op, snap: Snapshot): PlanOutcome => planOperation(op, snap, { clock, ids: idsFrom(), now: clock.now() });
const okBatch = (r: PlanOutcome): Batch => { if (!r.ok || r.batch === null) throw new Error(`应成功写入：${JSON.stringify(r)}`); return r.batch; };
const codeOf = (r: PlanOutcome) => (r.ok ? "ok" : r.error.code);
const textOf = (b: Batch, key: string) => JSON.parse(b.entries.find((e) => e.key === key)!.text);
const recOf = (b: Batch, id: string) => (textOf(b, "pending").records as DiskRecord[]).find((r) => r.record_id === id)!;
const input = (o: Partial<Extract<Op, { kind: "item.create" }>["input"]> = {}) => ({
  kind: "未完事项" as const, short: "税务", work: "测试", caseId: IDS.C1, primary: "工作", secondary: "甲公司事项",
  owners: ["成员乙"], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始" as const, note: "", urgent: false, ...o,
});
const create = (o: Parameters<typeof input>[0] = {}): Op => ({ kind: "item.create", expectRevision: 0, input: input(o) });

describe("a-001-04 allocateNumber", () => {
  it("表内最大 007、trash 里有 008 → U-W-00001-009", () => {
    const recs = [{ record_id: "a", 事项编号: "U-W-00001-007" }, { record_id: "b", 事项编号: "U-W-00002-011" }, { record_id: "t", 事项编号: "U-W-00001-008" }];
    expect(allocateNumber(recs, "W", "U-W-00001")).toBe("U-W-00001-009");
  });
  it("空表顶级 → U-W-00001；顶级跨码取最大", () => {
    expect(allocateNumber([], "W", null)).toBe("U-W-00001");
    expect(allocateNumber([{ record_id: "x", 事项编号: "U-P-00003" }, { record_id: "y", 事项编号: "U-W-00003-002" }], "W", null)).toBe("U-W-00004");
  });
  it("planOperation 新建子事项扫 trash.json：夹具表内到 007、回收站 recT1 占 008 → 009", async () => {
    const { snap } = await world();
    const b = okBatch(plan(create(), snap));
    expect(recOf(b, "recNew1")["事项编号"]).toBe("U-W-00001-009");
  });
});

describe("a-001-04 item.create", () => {
  it.each([
    ["未完事项不挂大事项 → case_required", { caseId: null, secondary: "乙公司" }, "case_required"],
    ["临时追加无负责人 → owner_required", { kind: "临时追加" as const, caseId: null, secondary: "乙公司", owners: [] }, "owner_required"],
    ["无节奏无计划时间 → due_required", { rhythm: null, due: null }, "due_required"],
    ["一级不在目录 → invalid_primary", { kind: "临时追加" as const, caseId: null, primary: "不存在的一级" }, "invalid_primary"],
    ["二级不在该一级下 → invalid_secondary", { kind: "临时追加" as const, caseId: null, secondary: "家务" }, "invalid_secondary"],
  ])("反例：%s", async (_n, o, code) => {
    const { snap } = await world();
    expect(codeOf(plan(create(o), snap))).toBe(code);
  });
  it("挂大事项时一级/二级取大事项的，不同则 notices follow_case；标题 short-work、层级/父事项/创建时间", async () => {
    const { snap } = await world();
    const r = plan(create({ caseId: IDS.C2, primary: "个人", secondary: "家务", short: "乙", work: "周会" }), snap);
    const rec = recOf(okBatch(r), "recNew1");
    expect(r.ok && r.extras.notices).toEqual([{ code: "follow_case" }]);
    expect(rec).toMatchObject({ 标题: "乙-周会", 一级标签: ["工作"], 二级标签: ["重点"], 层级: ["事项"], 父事项: [{ id: IDS.C2 }],
      事项编号: "U-W-00002-003", 创建时间: "2026-01-05T23:00:00.000+08:00", 任务属性: ["未完事项"], archived: false });
    expect(r.ok && r.extras.created).toEqual({ recordId: "recNew1" });
  });
  it("临时追加不挂大事项：顶级号、short 空时标题 = work", async () => {
    const { snap } = await world();
    const rec = recOf(okBatch(plan(create({ kind: "临时追加", caseId: null, secondary: "乙公司", short: "", work: "跑一趟" }), snap)), "recNew1");
    expect(rec).toMatchObject({ 标题: "跑一趟", 事项编号: "U-W-00006", 父事项: [], 任务属性: ["临时追加事项"] });
  });
  it("每个 op 一行日志：按存储日分日（圣保罗 01-05 12:00 → 01-05），seq 接 actions 末行", async () => {
    const { snap } = await world();
    const b = okBatch(plan(create(), snap));
    expect(b.journal.day).toBe("2026-01-05");
    expect(b.journal.line.endsWith("\n") && b.journal.line.split("\n").length).toBe(2);
    const line = JSON.parse(b.journal.line);
    expect(line).toMatchObject({ seq: 2, action_id: b.actionId, type: "create", table: "pending", record_id: "recNew1", source: "plugin", ts: "2026-01-05T23:00:00.000+08:00" });
  });
});

describe("a-001-04 item.update", () => {
  it("合并后整条再校验：清掉节奏又无计划时间 → due_required", async () => {
    const { snap } = await world();
    expect(codeOf(plan({ kind: "item.update", ref: { recordId: "recI1" }, patch: { rhythm: null, due: null }, expectRevision: 0 }, snap))).toBe("due_required");
  });
  it("只改 work：标题保留简称；日志只带改动列", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "item.update", ref: { recordId: "recI1" }, patch: { work: "改过" }, expectRevision: 0 }, snap));
    expect(recOf(b, "recI1")["标题"]).toBe("税务-改过");
    expect(JSON.parse(b.journal.line)).toMatchObject({ type: "update", before: { 标题: "税务-整理票据" }, after: { 标题: "税务-改过" } });
  });
  it("改挂大事项：跟随新大事项的一级/二级 + follow_case", async () => {
    const { snap } = await world();
    const r = plan({ kind: "item.update", ref: { recordId: "recI1" }, patch: { caseId: IDS.C3 }, expectRevision: 0 }, snap);
    expect(recOf(okBatch(r), "recI1")).toMatchObject({ 父事项: [{ id: IDS.C3 }], 一级标签: ["个人"], 二级标签: ["家务"] });
    expect(r.ok && r.extras.notices).toEqual([{ code: "follow_case" }]);
  });
});

describe("a-001-04 complete / uncomplete", () => {
  it("complete：状态完成、完成时间、旧状态完结；同批 day-marks 加 done + prev", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: 0 }, snap));
    expect(b.entries.map((e) => e.key).sort()).toEqual(["dayMarks", "pending"]);
    expect(recOf(b, "recI1")).toMatchObject({ 状态: ["完成"], 完成时间: "2026-01-05T23:00:00.000+08:00", 旧状态: "完结" });
    expect(textOf(b, "dayMarks").marks.at(-1)).toEqual({ kind: "done", table: "pending", recordId: "recI1", actId: null, time: null,
      date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00", prev: { 状态: ["进行中"], 完成时间: null, 旧状态: "正常开展中" } });
    expect(JSON.parse(b.journal.line).type).toBe("complete");
  });
  it("已完成再 complete → unchanged，不写", async () => {
    const { snap } = await world();
    expect(codeOf(plan({ kind: "item.complete", ref: { recordId: "recI10" }, expectRevision: 0 }, snap))).toBe("unchanged");
  });
  it("uncomplete recI14 无 prev、无 restoreTo → need_restore_status + choices", async () => {
    const { snap } = await world();
    const r = plan({ kind: "item.uncomplete", ref: { recordId: "recI14" }, expectRevision: 0 }, snap);
    expect(r).toEqual({ ok: false, error: { code: "need_restore_status", field: "status", choices: ["未开始", "进行中", "延期"] } });
  });
  it("uncomplete recI14 给 restoreTo 延期 → 状态 [延期]、完成时间 null；日志 set_status", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "item.uncomplete", ref: { recordId: "recI14" }, restoreTo: "延期", expectRevision: 0 }, snap));
    expect(recOf(b, "recI14")).toMatchObject({ 状态: ["延期"], 完成时间: null, 旧状态: "延期未开始" });
    expect(JSON.parse(b.journal.line).type).toBe("set_status");
  });
  it("uncomplete recI10 有 day-marks prev → [进行中]，那条 mark 同批删除", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "item.uncomplete", ref: { recordId: "recI10" }, expectRevision: 0 }, snap));
    expect(recOf(b, "recI10")).toMatchObject({ 状态: ["进行中"], 完成时间: null });
    expect(textOf(b, "dayMarks").marks.some((m: { recordId: string }) => m.recordId === "recI10")).toBe(false);
  });
});

describe("a-001-04 delete / case / restore", () => {
  it("item.delete：同一 batch 含 pending（archived、旧状态已删除/归档）与 trash entry（删除前整条）", async () => {
    const { snap } = await world();
    const r = plan({ kind: "item.delete", ref: { recordId: "recI2" }, expectRevision: 0 }, snap);
    const b = okBatch(r);
    expect(b.entries.map((e) => e.key).sort()).toEqual(["pending", "trash"]);
    expect(recOf(b, "recI2")).toMatchObject({ archived: true, 旧状态: "已删除/归档" });
    const entry = textOf(b, "trash").entries.at(-1);
    expect(entry).toMatchObject({ kind: "item", type: "未完事项", originalIndex: 5, caseId: IDS.C1, itemIds: ["recI2"] });
    expect(entry.records.recI2).toMatchObject({ archived: false, 旧状态: "延期未开始", 状态: ["延期"] });
    expect(r.ok && r.extras.trashId).toBe(entry.trashId);
  });
  it("case.create 同一级同二级同名 → 返回已有 caseId，不写", async () => {
    const { snap } = await world();
    expect(plan({ kind: "case.create", expectRevision: 0, input: { name: "年度税务", primary: "工作", secondary: "甲公司事项" } }, snap))
      .toEqual({ ok: true, batch: null, extras: { created: { caseId: IDS.C1 } } });
  });
  it("case.create 带 owners → 「负责人」等于输入；顶级号；二级空 → invalid_secondary", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "case.create", expectRevision: 0, input: { name: "新大事项", primary: "工作", secondary: "乙公司", owners: ["成员丙", "成员乙"] } }, snap));
    expect(recOf(b, "recNew1")).toMatchObject({ 负责人: ["成员丙", "成员乙"], 层级: ["大事项"], 事项编号: "U-W-00006", 父事项: [] });
    expect(codeOf(plan({ kind: "case.create", expectRevision: 0, input: { name: "x", primary: "工作", secondary: " " } }, snap))).toBe("invalid_secondary");
  });
  it("case.update 改二级 → 同批全部子事项跟着改；改 owners 不级联", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "case.update", ref: { caseId: IDS.C1 }, patch: { secondary: "乙公司" }, expectRevision: 0 }, snap));
    for (const id of ["recI1", "recI2", "recI5", "recI8", "recI14"]) expect(recOf(b, id)["二级标签"]).toEqual(["乙公司"]);
    expect(recOf(b, IDS.C1)["二级标签"]).toEqual(["乙公司"]);
    const o = okBatch(plan({ kind: "case.update", ref: { caseId: IDS.C3 }, patch: { owners: ["成员丙"] }, expectRevision: 0 }, snap));
    expect(recOf(o, IDS.C3)["负责人"]).toEqual(["成员丙"]);
    expect(recOf(o, "recI9")["负责人"]).toEqual(["成员乙"]);
  });
  it("case.delete：大事项 + 全部未归档子事项 archived，一个 trash entry（kind case）", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "case.delete", ref: { caseId: IDS.C3 }, expectRevision: 0 }, snap));
    for (const id of [IDS.C3, "recI9", "recI12", "recI13"]) expect(recOf(b, id)).toMatchObject({ archived: true, 旧状态: "已删除/归档" });
    const entry = textOf(b, "trash").entries.at(-1);
    expect(entry).toMatchObject({ kind: "case", caseId: IDS.C3, itemIds: ["recI9", "recI12", "recI13"] });
    expect(Object.keys(entry.records).sort()).toEqual([IDS.C3, "recI12", "recI13", "recI9"].sort());
  });
  it("trash.restore：按 records 还原（archived=false、旧状态按状态回填），删掉 entry，同一 batch", async () => {
    const { snap } = await world();
    const r = plan({ kind: "trash.restore", trashId: "trash_old_1", expectRevision: 0 }, snap);
    const b = okBatch(r);
    expect(b.entries.map((e) => e.key).sort()).toEqual(["pending", "trash"]);
    expect(recOf(b, "recT1")).toMatchObject({ archived: false, 旧状态: "停止", 事项编号: "U-W-00001-008" });
    expect(textOf(b, "trash").entries).toEqual([]);
    expect(r.ok && r.extras.restored).toEqual({ items: ["recT1"], cases: [] });
  });
  it("删掉的大事项下恢复单条子事项：原大事项一起恢复", async () => {
    const { repo } = await world();
    const ops = createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: true }) });
    await ops.apply({ kind: "item.delete", ref: { recordId: "recI9" }, expectRevision: 0 });
    const caseDel = await ops.apply({ kind: "case.delete", ref: { caseId: IDS.C3 }, expectRevision: 0 });
    expect(caseDel.ok).toBe(true);
    const snap = await repo.load();
    const trash = JSON.parse(snap.ok ? snap.value.files.trash!.text! : "{}");
    const itemEntry = trash.entries.find((e: { itemIds: string[]; kind: string }) => e.kind === "item" && e.itemIds.includes("recI9"));
    const r = await ops.apply({ kind: "trash.restore", trashId: itemEntry.trashId, expectRevision: 0 });
    expect(r.ok && r.restored).toEqual({ items: ["recI9"], cases: [IDS.C3] });
  });
});

describe("a-001-04 catalog", () => {
  it.each([
    [{ kind: "catalog.secondary.create", primary: "工作", name: "乙公司" }, "name_taken"],
    [{ kind: "catalog.secondary.create", primary: "工作", name: "未分类" }, "validation_failed"],
    [{ kind: "catalog.secondary.create", primary: "工作", name: "新建" }, "validation_failed"],
    [{ kind: "catalog.secondary.create", primary: "工作", name: "未分二级" }, "validation_failed"],
    [{ kind: "catalog.secondary.create", primary: "工作", name: "一二三四五六七八九十一二三四五六七八九十一" }, "validation_failed"],
    [{ kind: "catalog.secondary.create", primary: "不存在", name: "丙" }, "invalid_primary"],
    [{ kind: "catalog.abbr.create", caseId: null, name: "未分类" }, "validation_failed"],
  ])("反例 %o → %s", async (o, code) => {
    const { snap } = await world();
    const r = plan({ ...o, expectRevision: 0 } as Op, snap);
    expect(codeOf(r)).toBe(code);
    if (code === "validation_failed" && !r.ok) expect(r.error.field).toBe("name");
  });
  it("新二级写进 categories.json；新简称建 catalog.json（缺文件 expectSeq=null），重名再建 → name_taken", async () => {
    const { repo, snap } = await world();
    const b = okBatch(plan({ kind: "catalog.secondary.create", primary: "工作", name: "丙公司", expectRevision: 0 }, snap));
    expect(textOf(b, "categories").primaries["工作"]).toEqual(["甲公司事项", "重点", "乙公司", "丙公司"]);
    const ops = createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: true }) });
    const a = await ops.apply({ kind: "catalog.abbr.create", caseId: IDS.C1, name: "税", expectRevision: 0 });
    expect(a.ok && [...a.changed].sort()).toEqual(["actions", "catalog"]);
    const again = await ops.apply({ kind: "catalog.abbr.create", caseId: IDS.C1, name: "税", expectRevision: 0 });
    expect(again.ok ? "ok" : again.error.code).toBe("name_taken");
  });
});

describe("a-001-04 createItemOps 接线（真实 repo，root=ROOTS.sandbox）", () => {
  it("delete 时 trash 路径写失败 → 整批不落地，pending 不变（正式 safe-write v2 + 内存 FilePort）", async () => {
    const failTrash = (f: FilePort): FilePort => ({ ...f, write: async (p, d) => { if (p.includes("trash.json")) throw new Error("EIO: 模拟"); return f.write(p, d); } });
    const { files, repo } = await world((fp) => createSafeWriteV2(fp, { readSeq: readSeqOf, ...SANDBOX_DIRS }), failTrash);
    const before = await files.read(PENDING);
    const r = await createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: true }) })
      .apply({ kind: "item.delete", ref: { recordId: "recI2" }, expectRevision: 0 });
    expect(r.ok ? "ok" : r.error.code).toBe("io_failed");
    expect(await files.read(PENDING)).toBe(before);
  });
  it("成功：changed 如实（pending、trash、actions），trashId 返回，日志恰好一行", async () => {
    const { files, repo } = await world();
    const r = await createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: true }) })
      .apply({ kind: "item.delete", ref: { recordId: "recI2" }, expectRevision: 0 });
    expect(r.ok && [...r.changed].sort()).toEqual(["actions", "pending", "trash"]);
    expect(r.ok && r.trashId).toMatch(/^trash_/);
    expect((await files.read(`${SANDBOX}/actions/2026-01-05.jsonl`)).split("\n").filter(Boolean)).toHaveLength(1);
  });
  it("seq_conflict 原样返回", async () => {
    const { repo } = await world(() => ({ version: 2, transaction: async () => { throw { code: "seq_conflict" }; } }));
    const r = await createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: true }) })
      .apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: 0 });
    expect(r.ok ? "ok" : r.error.code).toBe("seq_conflict");
  });
  it("guard 拒 → 原码，零写入", async () => {
    const { files, repo } = await world();
    const before = await hashTree(files, `${ROOTS.sandboxHome}`);
    const r = await createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: false, code: "not_writer" }) })
      .apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: 0 });
    expect(r.ok ? "ok" : r.error.code).toBe("not_writer");
    expect(await hashTree(files, `${ROOTS.sandboxHome}`)).toEqual(before);
  });
  it("校验失败（need_restore_status）完整透传、零写入；同名复用 changed=[]", async () => {
    const { files, repo } = await world();
    const ops = createItemOps({ repo, clock, ids: idsFrom(), guard: () => ({ ok: true }) });
    const before = await hashTree(files, `${ROOTS.sandboxHome}`);
    const r = await ops.apply({ kind: "item.uncomplete", ref: { recordId: "recI14" }, expectRevision: 0 });
    expect(r).toEqual({ ok: false, error: { code: "need_restore_status", field: "status", choices: ["未开始", "进行中", "延期"] } });
    const same = await ops.apply({ kind: "case.create", expectRevision: 0, input: { name: "年度税务", primary: "工作", secondary: "甲公司事项" } });
    expect(same.ok && same.changed).toEqual([]);
    expect(same.ok && same.created).toEqual({ caseId: IDS.C1 });
    expect(await hashTree(files, `${ROOTS.sandboxHome}`)).toEqual(before);
  });
});
