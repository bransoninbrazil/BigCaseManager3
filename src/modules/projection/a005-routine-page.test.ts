// a-005 query {view:"routine"} 按组汇总，空组保留，机器人可见，下次触发含今天。
import { describe, expect, it } from "vitest";
import type { RoutineResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const SUN = {
  text: "周日 18:00：问负责人要本周周目标", kind: "weekly_6", time: "18:00", v: 330, id: "recR1#0",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [7] }, start: "2026-01-01",
  action: "问负责人要本周周目标", owners: ["负责人甲"], helpers: [], tz: "America/Sao_Paulo",
};
const WORK = {
  text: "工作日 18:00：提示填表人填日报", kind: "workdays", time: "18:00", v: 330, id: "recR1#2",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] }, start: "2026-01-01",
  action: "提示填表人填日报", owners: ["负责人乙"], helpers: [], tz: "America/Sao_Paulo",
};

function patchRoutine(files: Record<string, string>, records: unknown[]): void {
  const p = `${ROOT}/tables/GBOT多维表格-例行管理事项.json`;
  const doc = JSON.parse(files[p]!) as { records: unknown[] };
  doc.records = records;
  files[p] = JSON.stringify(doc);
}

const fixtureRecords = [
  {
    record_id: "recR1", 事项: "每日收尾清单", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: [], 协助人: [], 状态: [], 例行规则: [SUN, WORK],
  },
];

const page = (records: unknown[] = fixtureRecords, primary: string | null = null) =>
  query(projSnap((f) => patchRoutine(f, records)), { view: "routine", primary }) as RoutineResult;

describe("a-005 routine 页投影", () => {
  it("工作日动作 nextDay 是今天 2026-01-05；周日动作是 2026-01-11；组头有动作数", () => {
    const r = page();
    expect(r.view).toBe("routine");
    const g = r.groups.find((x) => x.recordId === "recR1");
    expect(g).toBeTruthy();
    expect(g?.actCount).toBe(2);
    expect(g?.name).toBe("每日收尾清单");
    const work = g?.acts.find((a) => a.actId === "recR1#2");
    expect(work?.nextDay).toBe("2026-01-05");
    expect(work?.ruleText).toBe("工作日");
    const sun = g?.acts.find((a) => a.actId === "recR1#0");
    expect(sun?.nextDay).toBe("2026-01-11");
    expect(sun?.ruleText).toBe("每周日");
  });
  it("空组仍出现；机器人动作也列出；可按一级筛选", () => {
    const r = page([
      {
        record_id: "recR3", 事项: "空组", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
        负责人: [], 协助人: [], 状态: [], 例行规则: [],
      },
      {
        record_id: "recR4", 事项: "机器人组", 事项说明: "", 一级标签: ["个人"], 二级标签: ["家务"],
        负责人: [], 协助人: [], 状态: [],
        例行规则: [{
          v: 330, id: "recR4#0", kind: "daily", cycle: { kind: "every", every: 1, unit: "day" },
          text: "每天：巡检", time: null, start: "2026-01-01", action: "巡检",
          owners: ["机器人甲"], helpers: [], tz: "America/Sao_Paulo",
        }],
      },
    ]);
    expect(r.groups.find((g) => g.recordId === "recR3")).toMatchObject({ actCount: 0, name: "空组" });
    expect(r.groups.find((g) => g.recordId === "recR4")?.acts.some((a) => a.owners.includes("机器人甲"))).toBe(true);
    const onlyWork = page([
      fixtureRecords[0],
      {
        record_id: "recR4", 事项: "机器人组", 事项说明: "", 一级标签: ["个人"], 二级标签: ["家务"],
        负责人: [], 协助人: [], 状态: [],
        例行规则: [{
          v: 330, id: "recR4#0", kind: "daily", cycle: { kind: "every", every: 1, unit: "day" },
          text: "每天：巡检", time: null, start: "2026-01-01", action: "巡检",
          owners: ["机器人甲"], helpers: [], tz: "America/Sao_Paulo",
        }],
      },
    ], "工作");
    expect(onlyWork.groups.length).toBeGreaterThan(0);
    expect(onlyWork.groups.every((g) => g.primary === "工作")).toBe(true);
  });
});
