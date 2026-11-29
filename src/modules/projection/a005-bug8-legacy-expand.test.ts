// a-005 bug 8：仅有旧 kind、没有完整 cycle 的组，按请求区间完整展开，不限本月。
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

function patchRoutine(files: Record<string, string>): void {
  const p = `${ROOT}/tables/GBOT多维表格-例行管理事项.json`;
  const doc = JSON.parse(files[p]!) as { records: unknown[] };
  doc.records = [{
    record_id: "recR8", 事项: "旧组月末", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: [], 协助人: [], 状态: [],
    例行规则: [
      { id: "recR8#0", kind: "monthly_last_day", time: null, start: "2025-12-01", action: "归档", owners: ["负责人甲"], helpers: [] },
    ],
  }];
  files[p] = JSON.stringify(doc);
}

const cal = (anchor: string) =>
  query(projSnap(patchRoutine), { view: "calendar", who: "all", mode: "month", anchor } as CalendarSpec) as CalendarResult;

describe("a-005 bug 8 旧 kind 跨月展开", () => {
  it("没有 cycle 的 monthly_last_day 在 2 月和 3 月最后一天都有圆点，不只是 1 月（今天所在月）", () => {
    const feb = cal("2026-02");
    const mar = cal("2026-03");
    expect(feb.cells.find((c) => c.day === "2026-02-28")?.routines.some((x) => x.actId === "recR8#0")).toBe(true);
    expect(mar.cells.find((c) => c.day === "2026-03-31")?.routines.some((x) => x.actId === "recR8#0")).toBe(true);
  });
});
