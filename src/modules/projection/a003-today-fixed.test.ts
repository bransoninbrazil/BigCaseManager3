// a-003 today 底部例行·日常：内存/占位字段按 ANSWERS 脱敏示例，不用真名。工作日动作应出现在设备今天；打卡后进 done，不留在 fixed。
import { describe, expect, it } from "vitest";
import type { TodayResult, TodaySpec } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const spec: TodaySpec = { view: "today", primary: null, priority: false, who: "all" };
const SUN = {
  text: "周日 18:00：问负责人要本周周目标", kind: "weekly_6", time: "18:00", v: 330, id: "recR1#0",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [7] }, start: "2026-01-01",
  action: "问负责人要本周周目标", owners: ["负责人甲"], helpers: [], person_ids: { owners: ["p_001"], helpers: [] },
  tz: "America/Sao_Paulo",
};
const WORK = {
  text: "工作日 18:00：提示填表人填日报", kind: "workdays", time: "18:00", v: 330, id: "recR1#2",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] }, start: "2026-01-01",
  action: "提示填表人填日报", owners: ["负责人乙"], helpers: [], person_ids: { owners: ["p_002"], helpers: [] },
  tz: "America/Sao_Paulo",
};

function patchTables(files: Record<string, string>): void {
  const routinePath = `${ROOT}/tables/GBOT多维表格-例行管理事项.json`;
  const dailyPath = `${ROOT}/tables/GBOT多维表格-下属日常工作清单-工程.json`;
  const routine = JSON.parse(files[routinePath]!) as { records: unknown[] };
  routine.records = [{
    record_id: "recR1", 事项: "每日收尾清单", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: ["负责人甲"], 协助人: [], 状态: [], 例行规则: [SUN, WORK],
  }];
  files[routinePath] = JSON.stringify(routine);
  const daily = JSON.parse(files[dailyPath]!) as { records: unknown[] };
  daily.records = [{
    record_id: "recD1", 小事项: "税务-核对底稿", 未完编号: "U-W-00001-002", 大事项: "年度税务",
    负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: null,
  }];
  files[dailyPath] = JSON.stringify(daily);
}

describe("a-003 today view 底部例行·日常", () => {
  it("2026-01-05 是周一：工作日动作和开着的日常出现在 fixed，周日动作不出现；fixed 行 mark 为 null", () => {
    const r = query(projSnap(patchTables), spec) as TodayResult;
    expect(r.view).toBe("today");
    const ids = r.fixed.map((x) => x.rowId).sort();
    expect(ids).toEqual(["recD1", "recR1#2"]);
    expect(r.fixed.find((x) => x.rowId === "recR1#2")).toMatchObject({
      kind: "routine", recordId: "recR1", actId: "recR1#2", time: "18:00", mark: null,
    });
    expect(r.fixed.find((x) => x.rowId === "recD1")).toMatchObject({ kind: "daily", recordId: "recD1", actId: null, mark: null });
    expect(r.fixed.some((x) => x.actId === "recR1#0")).toBe(false);
    expect(r.counts.fixed).toBe(2);
  });
  it("今天已打卡的例行动作不留在 fixed，进入 done 当天", () => {
    const r = query(projSnap((f) => {
      patchTables(f);
      const p = `${ROOT}/day-marks.json`;
      const doc = JSON.parse(f[p]!) as { marks: unknown[] };
      doc.marks.push({
        kind: "done", table: "routine", recordId: "recR1", actId: "recR1#2", time: "18:00",
        date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00", prev: {},
      });
      f[p] = JSON.stringify(doc);
    }), spec) as TodayResult;
    expect(r.fixed.map((x) => x.rowId)).toEqual(["recD1"]);
    const day = r.done.find((d) => d.day === "2026-01-05");
    expect(day?.rows.some((x) => "rowId" in x && x.rowId === "recR1#2" || x.recordId === "recR1")).toBe(true);
  });
});
