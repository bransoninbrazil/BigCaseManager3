import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
it("projection 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildProjection } from "./contract";
import { FILES } from "../repo/contract";
import type { FileKey, LoadedFile, Snapshot } from "../repo/contract";
import type { FlowResult, FlowSpec, Options } from "../store/contract";
import { bcFiles, ROOT, MINE, IDS } from "../../../tests/fixtures/bc";
import { expectedUnderChainShort } from "../../../tests/compat/v504/chain-short";

const EMPTY_OPTIONS: Options = { primaries: [], secondaries: [], cases: [], abbrs: [], people: [], primaryColors: {}, priorityColorKey: "" };

function snapshotFrom(files: Record<string, string>, drop: readonly FileKey[] = []): Snapshot {
  const loaded: Partial<Record<FileKey, LoadedFile>> = {};
  for (const key of Object.keys(FILES) as FileKey[]) {
    if (drop.includes(key)) {
      loaded[key] = { key, text: null, seq: null };
      continue;
    }
    loaded[key] = { key, text: files[`${ROOT}/${FILES[key].relative}`] ?? null, seq: null };
  }
  return { files: loaded, seq: {}, warnings: [] };
}

function ctx() {
  return { mine: new Set<string>(MINE), options: EMPTY_OPTIONS, revision: 1 };
}

function flow(snapshot: Snapshot, spec: FlowSpec): FlowResult {
  const res = buildProjection(snapshot, ctx()).query(spec);
  if (res.view !== "flow") throw new Error("expected flow");
  return res;
}

type Golden = {
  spec: FlowSpec;
  ids: string[];
  count: number;
  groups: { recordId: string; primary: string; secondary: string; caseId: string | null }[];
};

it("golden v504 五条规格 ids 与分组一致（链按大事项+简称，差异见 chain-short）", () => {
  const golden = JSON.parse(readFileSync(join(__dirname, "../../../tests/compat/v504/golden.json"), "utf8")) as Golden[];
  const snapshot = snapshotFrom(bcFiles());
  for (const g0 of golden) {
    // 按新链规则（A）：期望 = 5.0.4 golden + 链差异表（tests/compat/v504/chain-short.ts）
    const g = { ...g0, ...expectedUnderChainShort(g0) };
    const res = flow(snapshot, g0.spec);
    expect(res.rows.length).toBe(g.count);
    expect(res.counts.visible).toBe(g.count); // 审合时改（A）：补计数校验
    expect(res.counts.who[g.spec.who]).toBe(g.count);
    expect(res.groups.flatMap((x) => x.rows).length).toBe(g.count);
    expect([...res.rows.map((r) => r.recordId)].sort()).toEqual([...g.ids].sort());
    expect(res.rows.map((r) => ({ recordId: r.recordId, primary: r.primary, secondary: r.secondary, caseId: r.caseId }))).toEqual(g.groups);
  }
});

it("默认 open+all 口径", () => {
  const snapshot = snapshotFrom(bcFiles());
  const res = flow(snapshot, { view: "flow", primary: null, priority: false, who: "all", status: "open" });
  expect(res.counts.botsHidden).toBe(1);
  const recI4 = res.rows.find((r) => r.recordId === "recI4");
  expect(recI4?.primary).toBe("工作");
  expect(recI4?.secondary).toBe("重点");
  expect(recI4?.colorKey).toBe("priority");
  const ids = res.rows.map((r) => r.recordId);
  for (const bad of ["recI5", "recI12", "recI13", "recI7", "recI8"]) expect(ids).not.toContain(bad);
  const done = flow(snapshot, { view: "flow", primary: null, priority: false, who: "all", status: "done" });
  const doneIds = done.rows.map((r) => r.recordId);
  expect(doneIds).toContain("recI10");
  expect(doneIds).toContain("recI14");
});

it("未知一级为空且缺 people 不抛", () => {
  const snapshot = snapshotFrom(bcFiles());
  const res = flow(snapshot, { view: "flow", primary: "不存在的一级", priority: false, who: "all", status: "open" });
  expect(res.rows.length).toBe(0);
  expect(res.groups.length).toBe(0);
  const noPeople = snapshotFrom(bcFiles(), ["people", "botsSeed"]);
  const res2 = flow(noPeople, { view: "flow", primary: null, priority: false, who: "all", status: "open" });
  expect(res2.counts.botsHidden).toBe(0);
});

it("options 颜色与组内颜色一致", () => {
  const snapshot = snapshotFrom(bcFiles());
  const res = flow(snapshot, { view: "flow", primary: null, priority: false, who: "all", status: "open" });
  expect(res.options.priorityColorKey).toBe("priority");
  for (const p of ["行程", "个人", "工作", "课程", "其他"]) expect(res.options.primaryColors[p]).toBeDefined();
  for (const g of res.groups) for (const r of g.rows) expect(r.colorKey).toBe(g.colorKey);
  const recI9 = res.rows.find((r) => r.recordId === "recI9");
  expect(recI9?.colorKey).toBe("personal");
});

// 审合时改（A）：5.0.4 先筛谁再取链最新——链最新一条是别人的、旧一条是我的，「我的」仍显示旧那条
it("链内新旧分属不同人：先筛谁再取最新（5.0.4 chainRows500 同序）", () => {
  const files = bcFiles();
  const key = `${ROOT}/${FILES.pending.relative}`;
  const table = JSON.parse(files[key] ?? "{}") as { records: Record<string, unknown>[] };
  const me = [...MINE][0] ?? "";
  table.records.push(
    { record_id: "recX1", 层级: ["事项"], 标题: "链测-甲", 一级标签: ["个人"], 二级标签: ["家务"], 状态: ["进行中"], 负责人: [me], 创建时间: "2026-01-01T09:00:00+08:00" },
    { record_id: "recX2", 层级: ["事项"], 标题: "链测-甲", 一级标签: ["个人"], 二级标签: ["家务"], 状态: ["进行中"], 负责人: ["外人丙"], 创建时间: "2026-01-02T09:00:00+08:00" },
  );
  files[key] = JSON.stringify(table);
  const snap = snapshotFrom(files);
  const mineIds = flow(snap, { view: "flow", primary: null, priority: false, who: "mine", status: "open" }).rows.map((r) => r.recordId);
  const allIds = flow(snap, { view: "flow", primary: null, priority: false, who: "all", status: "open" }).rows.map((r) => r.recordId);
  expect(mineIds).toContain("recX1");
  expect(allIds).toContain("recX2");
  expect(allIds).not.toContain("recX1");
});

const OPEN_ALL: FlowSpec = { view: "flow", primary: null, priority: false, who: "all", status: "open" };

function snapshotWith(extra: readonly Record<string, unknown>[]): Snapshot {
  const files = bcFiles();
  const key = `${ROOT}/${FILES.pending.relative}`;
  const table = JSON.parse(files[key] ?? "{}") as { records: Record<string, unknown>[] };
  table.records.push(...extra);
  files[key] = JSON.stringify(table);
  return snapshotFrom(files);
}

function diskItem(id: string, o: Record<string, unknown>): Record<string, unknown> {
  return {
    record_id: id, 层级: ["事项"], 状态: ["进行中"], 负责人: ["成员甲"],
    一级标签: ["工作"], 二级标签: ["甲公司事项"], 父事项: [], 创建时间: "2026-01-01T09:00:00+08:00",
    ...o,
  };
}

it("同大事项、同简称不同工作 → 同一链只显示较新一条", () => {
  const snap = snapshotWith([
    diskItem("recZ1", { 标题: "链测-甲", 父事项: [{ id: IDS.C1 }], 创建时间: "2026-01-01T09:00:00+08:00" }),
    diskItem("recZ2", { 标题: "链测-乙", 父事项: [{ id: IDS.C1 }], 创建时间: "2026-01-02T09:00:00+08:00" }),
  ]);
  const ids = flow(snap, OPEN_ALL).rows.map((r) => r.recordId);
  expect(ids).toContain("recZ2");
  expect(ids).not.toContain("recZ1");
});

it("同大事项、无简称 → 两条链", () => {
  const snap = snapshotWith([
    diskItem("recZ3", { 标题: "链测甲", 父事项: [{ id: IDS.C1 }] }),
    diskItem("recZ4", { 标题: "链测乙", 父事项: [{ id: IDS.C1 }] }),
  ]);
  const ids = flow(snap, OPEN_ALL).rows.map((r) => r.recordId);
  expect(ids).toContain("recZ3");
  expect(ids).toContain("recZ4");
});

it("不同大事项、同简称 → 两条链", () => {
  const snap = snapshotWith([
    diskItem("recZ5", { 标题: "链测-同", 父事项: [{ id: IDS.C1 }] }),
    diskItem("recZ6", { 标题: "链测-同", 父事项: [{ id: IDS.C2 }] }),
  ]);
  const ids = flow(snap, OPEN_ALL).rows.map((r) => r.recordId);
  expect(ids).toContain("recZ5");
  expect(ids).toContain("recZ6");
});

it("未挂大事项：同简称二级不同两条链，二级相同一条链", () => {
  const diff = snapshotWith([
    diskItem("recZ7", { 标题: "孤链-甲", 父事项: [], 二级标签: ["甲公司事项"] }),
    diskItem("recZ8", { 标题: "孤链-乙", 父事项: [], 二级标签: ["乙公司"] }),
  ]);
  const idsDiff = flow(diff, OPEN_ALL).rows.map((r) => r.recordId);
  expect(idsDiff).toContain("recZ7");
  expect(idsDiff).toContain("recZ8");
  const same = snapshotWith([
    diskItem("recZ9", { 标题: "孤链-甲", 父事项: [], 二级标签: ["乙公司"], 创建时间: "2026-01-01T09:00:00+08:00" }),
    diskItem("recZ10", { 标题: "孤链-乙", 父事项: [], 二级标签: ["乙公司"], 创建时间: "2026-01-02T09:00:00+08:00" }),
  ]);
  const idsSame = flow(same, OPEN_ALL).rows.map((r) => r.recordId);
  expect(idsSame).toContain("recZ10");
  expect(idsSame).not.toContain("recZ9");
});

// 审合时改（A）：D7 未完档每链取最新的未完成行；全部档 = 未完档行 + 已完成档行（计数 all = open + done）
it("合链后链最新已完成：未完档仍出较早未完成那条，已完成档出完成那条，全部档两条都在", () => {
  const snap = snapshotWith([
    diskItem("recZ11", { 标题: "链完-起草", 父事项: [{ id: IDS.C1 }], 创建时间: "2026-01-01T09:00:00+08:00" }),
    diskItem("recZ12", { 标题: "链完-定稿", 父事项: [{ id: IDS.C1 }], 状态: ["完成"], 完成时间: "2026-01-03T09:00:00+08:00", 创建时间: "2026-01-02T09:00:00+08:00" }),
    diskItem("recZ13", { 标题: "链消-甲", 父事项: [{ id: IDS.C1 }], 创建时间: "2026-01-01T09:00:00+08:00" }),
    diskItem("recZ14", { 标题: "链消-乙", 父事项: [{ id: IDS.C1 }], 状态: ["取消"], 创建时间: "2026-01-02T09:00:00+08:00" }),
  ]);
  const open = flow(snap, OPEN_ALL);
  const openIds = open.rows.map((r) => r.recordId);
  expect(openIds).toContain("recZ11");
  expect(openIds).not.toContain("recZ12");
  expect(openIds).toContain("recZ13");
  const doneIds = flow(snap, { ...OPEN_ALL, status: "done" }).rows.map((r) => r.recordId);
  expect(doneIds).toContain("recZ12");
  const all = flow(snap, { ...OPEN_ALL, status: "all" });
  const allIds = all.rows.map((r) => r.recordId);
  expect(allIds).toEqual(expect.arrayContaining(["recZ11", "recZ12"]));
  expect(all.counts.status.all).toBe(all.counts.status.open + all.counts.status.done);
  expect(all.counts.visible).toBe(all.rows.length);
});
