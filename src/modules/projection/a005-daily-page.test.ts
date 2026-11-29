// a-005 query {view:"daily"} 按大事项分组，未挂置底，完成状态筛选。
import { describe, expect, it } from "vitest";
import type { DailyPageResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

function patchDaily(files: Record<string, string>, records: unknown[]): void {
  const p = `${ROOT}/tables/GBOT多维表格-下属日常工作清单-工程.json`;
  const doc = JSON.parse(files[p]!) as { records: unknown[] };
  doc.records = records;
  files[p] = JSON.stringify(doc);
}

const hung = {
  record_id: "recD1", 小事项: "税务-核对底稿", 未完编号: "U-W-00001-002", 大事项: "年度税务",
  负责人: ["成员甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  进度说明: "进行中", "完成%": 20, 反馈日期: "2026-01-04", 计划完成日: "2026-01-08",
};
const done = {
  record_id: "recD2", 小事项: "税务-已收口", 未完编号: "U-W-00001-002", 大事项: "年度税务",
  负责人: ["负责人甲"], 协助人: [], 当前状态: "已完成", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  进度说明: "", "完成%": 100, 反馈日期: null, 计划完成日: "2026-01-03",
};
const loose = {
  record_id: "recD3", 小事项: "未挂的杂事", 未完编号: "", 大事项: "",
  负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["个人"], 二级标签: ["家务"],
  进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: null,
};

const page = (status: "open" | "done" | "all" = "open", primary: string | null = null) =>
  query(projSnap((f) => patchDaily(f, [hung, done, loose])), { view: "daily", primary, status }) as DailyPageResult;

describe("a-005 daily 页投影", () => {
  it("挂上的日常进大事项组，反查到 caseId；未挂组名是「未挂大事项」且恒在最后", () => {
    const r = page("all");
    expect(r.view).toBe("daily");
    expect(r.groups.length).toBeGreaterThanOrEqual(2);
    expect(r.groups[r.groups.length - 1]?.key).toBe("");
    expect(r.groups[r.groups.length - 1]?.caseName).toBe("未挂大事项");
    expect(r.groups[r.groups.length - 1]?.caseId).toBeNull();
    const tax = r.groups.find((g) => g.caseId === "recC1" || g.key === "recC1");
    expect(tax).toBeTruthy();
    expect(tax?.caseName).toBe("年度税务");
    expect(tax?.rows.find((x) => x.recordId === "recD1")).toMatchObject({
      name: "税务-核对底稿", caseId: "recC1", itemId: "recI1", itemNumber: "U-W-00001-002",
      owners: ["成员甲"], ownerIds: ["p_001"],
    });
  });
  it("status open 不含已完成；counts 在一级筛选之后、状态筛选之前计", () => {
    const openWork = page("open", "工作");
    const ids = openWork.groups.flatMap((g) => g.rows.map((x) => x.recordId));
    expect(ids).toContain("recD1");
    expect(ids).not.toContain("recD2");
    expect(ids).not.toContain("recD3");
    expect(openWork.counts.open).toBe(1);
    expect(openWork.counts.done).toBe(1);
    expect(openWork.counts.visible).toBe(1);
  });
});
