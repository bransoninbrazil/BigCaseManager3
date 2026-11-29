// a-006 query {view:"excel"}：pending+临时追加，排除机器人/日常/例行；筛选、排序、侧车 abbrOnly、跟进频率只读。
import { describe, expect, it } from "vitest";
import type { ExcelResult, ExcelSpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

function excel(patch?: (files: Record<string, string>) => void, spec: Partial<ExcelSpec> = {}): ExcelResult {
  const full: ExcelSpec = {
    view: "excel",
    primary: null,
    priority: false,
    who: "all",
    status: "open",
    search: "",
    sort: null,
    filters: {},
    ...spec,
  };
  return query(projSnap(patch), full) as ExcelResult;
}

function addRows(files: Record<string, string>, rows: (Record<string, unknown> & { record_id: string })[]): void {
  editRecords(files, ROOT, {}, rows);
}

function putSidecar(files: Record<string, string>, abbrOnly: Record<string, true>): void {
  files[`${ROOT}/excel-local.json`] = JSON.stringify({ schema: "bigcase-excel-local/v1", seq: 1, abbrOnly });
}

const ITEM = {
  层级: ["事项"], 父事项: [], 任务属性: ["未完事项"], 状态: ["进行中"],
  一级标签: ["个人"], 二级标签: ["家务"], 负责人: ["负责人甲"], 协助人: ["负责人乙"],
  计划完成时间: null, 事项目标完成时间: null, 跟进节奏: "每周一", 备注: "",
  创建时间: "2026-01-03T09:00:00.000+08:00", archived: false,
};

describe("a-006 excel 页投影", () => {
  it("只含 pending 的未完事项和临时追加；归档和机器人行不进表", () => {
    const r = excel();
    expect(r.view).toBe("excel");
    const ids = r.rows.map((x) => x.recordId);
    expect(ids).not.toContain("recI7"); // 归档
    expect(ids).not.toContain("recI8"); // 机器人
    expect(ids).toContain("recI3"); // 临时追加
    expect(ids).toContain("recI1");
    expect(ids).not.toContain("recC1");
    expect(r.counts.botsHidden).toBeGreaterThanOrEqual(1);
    expect(r.counts.visible).toBe(r.rows.length);
  });

  it("status open 不含完成/取消；done 只含完成；all 含取消且 cancelled/faded", () => {
    const open = excel();
    expect(open.rows.some((x) => x.status === "完成" || x.status === "取消")).toBe(false);
    const done = excel(undefined, { status: "done" });
    expect(done.rows.length).toBeGreaterThan(0);
    expect(done.rows.every((x) => x.status === "完成")).toBe(true);
    const all = excel(undefined, { status: "all" });
    const cancelled = all.rows.find((x) => x.recordId === "recI6");
    expect(cancelled).toMatchObject({ cancelled: true, faded: true, status: "取消" });
    expect(all.counts.total).toBeGreaterThan(open.counts.total);
  });

  it("who / primary / search / 列头筛选与 counts、facets 口径", () => {
    const patch = (f: Record<string, string>) => addRows(f, [
      { ...ITEM, record_id: "recX1", 标题: "甲组-文档", 备注: "可搜索词", 一级标签: ["个人"], 二级标签: ["家务"] },
      { ...ITEM, record_id: "recX2", 标题: "乙组-表格", 备注: "", 一级标签: ["工作"], 二级标签: ["乙公司"], 父事项: [], 任务属性: ["临时追加事项"] },
    ]);
    const mine = excel(patch, { who: "mine", search: "", primary: null });
    // 默认 mine 是夹具当前用户；改用 search 定位自建行
    const searched = excel(patch, { status: "open", search: "可搜索词" });
    expect(searched.rows.map((x) => x.recordId)).toEqual(["recX1"]);
    expect(searched.counts.total).toBe(1);
    expect(searched.counts.visible).toBe(1);

    const byPrimary = excel(patch, { primary: "个人", search: "甲组" });
    expect(byPrimary.rows).toHaveLength(1);

    const beforeFilter = excel(patch, { search: "组" });
    expect(beforeFilter.counts.total).toBe(2);
    const workFacet = beforeFilter.facets.work.map((x) => x.value).sort();
    expect(workFacet).toEqual(["文档", "表格"]);

    const filtered = excel(patch, { search: "组", filters: { work: ["文档"] } });
    expect(filtered.rows.map((x) => x.recordId)).toEqual(["recX1"]);
    expect(filtered.counts.total).toBe(2);
    expect(filtered.counts.visible).toBe(1);
    expect(filtered.facets.work).toEqual(beforeFilter.facets.work);
    expect(mine.view).toBe("excel");
  });

  it("sort 按 cells 升序，空值在有值之后；null 时按创建时间升序", () => {
    const patch = (f: Record<string, string>) => addRows(f, [
      { ...ITEM, record_id: "recS1", 标题: "排序-乙", 备注: "b", 创建时间: "2026-01-02T09:00:00.000+08:00" },
      { ...ITEM, record_id: "recS2", 标题: "排序-甲", 备注: "a", 创建时间: "2026-01-04T09:00:00.000+08:00" },
      { ...ITEM, record_id: "recS3", 标题: "排序-空", 备注: "", 创建时间: "2026-01-03T09:00:00.000+08:00" },
    ]);
    const sorted = excel(patch, { search: "排序", sort: { col: "note", dir: "asc" } });
    expect(sorted.rows.map((x) => x.recordId)).toEqual(["recS2", "recS1", "recS3"]);
    const natural = excel(patch, { search: "排序" });
    expect(natural.rows.map((x) => x.recordId)).toEqual(["recS1", "recS3", "recS2"]);
  });

  it("简称/具体工作拆分；abbrOnly 侧车只标 short；跟进频率进 rhythmHint 且 cells.rhythm 只用节奏", () => {
    const patch = (f: Record<string, string>) => {
      addRows(f, [
        { ...ITEM, record_id: "recN1", 标题: "简称甲", 跟进节奏: "", 跟进频率: "每两周" },
        { ...ITEM, record_id: "recN2", 标题: "简称乙-具体工作乙", 跟进节奏: "每周三" },
      ]);
      putSidecar(f, { recN1: true });
    };
    const r = excel(patch, { search: "简称" });
    const only = r.rows.find((x) => x.recordId === "recN1");
    const both = r.rows.find((x) => x.recordId === "recN2");
    expect(only).toMatchObject({ short: "简称甲", work: "", abbrOnly: true, rhythm: "", rhythmHint: "每两周", cells: { rhythm: "" } });
    expect(both).toMatchObject({ short: "简称乙", work: "具体工作乙", abbrOnly: false, rhythm: "每周三" });
  });

  it("due 换算到设备时区拆成 date/time，不把 YYYY-MM-DD HH:mm 当展示字段；仅日期 time 为 null", () => {
    const patch = (f: Record<string, string>) => addRows(f, [
      { ...ITEM, record_id: "recT1", 标题: "日期-时刻", 计划完成时间: "2026-01-06T09:00:00.000+08:00", 事项目标完成时间: "2026-01-20" },
      { ...ITEM, record_id: "recT2", 标题: "日期-仅日", 计划完成时间: "2026-01-08" },
    ]);
    const r = excel(patch, { search: "日期" });
    const timed = r.rows.find((x) => x.recordId === "recT1");
    const dayOnly = r.rows.find((x) => x.recordId === "recT2");
    // 存储 01-06 09:00+08 = 圣保罗 01-05 22:00
    expect(timed?.due).toEqual({ date: "2026-01-05", time: "22:00" });
    expect(timed?.target).toEqual({ date: "2026-01-20", time: null });
    expect(timed?.cells.due).toBe("2026-01-05 22:00");
    expect(dayOnly?.due).toEqual({ date: "2026-01-08", time: null });
    expect(JSON.stringify(timed)).not.toContain("YYYY-MM-DD HH:mm");
  });

  it("who=mine 用注入的当前用户，命中负责人或协助人；无人员算 mine", () => {
    const patch = (f: Record<string, string>) => addRows(f, [
      { ...ITEM, record_id: "recW1", 标题: "人选-甲的", 负责人: ["负责人甲"], 协助人: [] },
      { ...ITEM, record_id: "recW2", 标题: "人选-乙的", 负责人: ["负责人乙"], 协助人: [] },
      { ...ITEM, record_id: "recW3", 标题: "人选-无主", 负责人: [], 协助人: [] },
    ]);
    const spec: Partial<ExcelSpec> = { search: "人选", who: "mine" };
    const r = query(projSnap(patch), {
      view: "excel", primary: null, priority: false, who: "mine", status: "open", search: "人选", sort: null, filters: {},
    }, { mine: new Set(["负责人甲"]) }) as ExcelResult;
    expect(r.rows.map((x) => x.recordId).sort()).toEqual(["recW1", "recW3"]);
    const others = excel(patch, { ...spec, who: "others" });
    // others 仍用夹具当前用户，乙的/甲的都算 others；改为注入
    const others2 = query(projSnap(patch), {
      view: "excel", primary: null, priority: false, who: "others", status: "open", search: "人选", sort: null, filters: {},
    }, { mine: new Set(["负责人甲"]) }) as ExcelResult;
    expect(others2.rows.map((x) => x.recordId)).toEqual(["recW2"]);
    expect(others.view).toBe("excel");
  });
});
