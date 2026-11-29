/** 0.1.0 对照需修回归：上海午夜日期、空 mine 的 who、日常 重点 过滤、动作 ID 别名。只用占位名。 */
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec, TodayResult, TodaySpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";
import { findMark, sameActId, type DayMarksDoc } from "../day-marks/contract";

const calSpec = (o: Partial<CalendarSpec> = {}): CalendarSpec =>
  ({ view: "calendar", who: "all", mode: "month", anchor: "2026-01", ...o });
const cal = (patch?: (f: Record<string, string>) => void, o?: Partial<CalendarSpec>, extra?: { mine?: Set<string> }) =>
  query(projSnap(patch), calSpec(o), extra) as CalendarResult;
const idsOn = (r: CalendarResult, day: string) =>
  r.cells.find((c) => c.day === day)?.items.map((x) => x.recordId) ?? [];

describe("a010 对照需修：日期与 who", () => {
  it("上海午夜 +08:00 的纯日期 due 落在该日历日，不提前一天到圣保罗", () => {
    const r = cal((f) => editRecords(f, ROOT, {
      recI2: { 计划完成时间: "2026-01-04T00:00:00.000+08:00" },
    }));
    expect(idsOn(r, "2026-01-04")).toContain("recI2");
    expect(idsOn(r, "2026-01-03")).not.toContain("recI2");
  });

  it("带钟点的 +08:00 due 仍按设备时区归格（09:00+08 → 圣保罗前日）", () => {
    const r = cal();
    expect(idsOn(r, "2026-01-03")).toContain("recI2");
  });

  it("mine 为空时，无负责人事项不进 who=mine，仍在 all", () => {
    const patch = (f: Record<string, string>) => editRecords(f, ROOT, {
      recI9: { 计划完成时间: "2026-01-08T00:00:00.000+08:00", 负责人: [], 协助人: [] },
    });
    const empty = { mine: new Set<string>() };
    const rAll = cal(patch, { who: "all" }, empty);
    const rMine = cal(patch, { who: "mine" }, empty);
    expect(idsOn(rAll, "2026-01-08")).toContain("recI9");
    expect(idsOn(rMine, "2026-01-08")).not.toContain("recI9");
  });
});

describe("a010 对照需修：当下 重点 日常过滤", () => {
  it("无一级二级、挂到非 重点 事项的日常不进 priority=true 的 fixed，仍在 priority=false", () => {
    const patch = (f: Record<string, string>) => {
      const dailyPath = `${ROOT}/tables/GBOT多维表格-下属日常工作清单-工程.json`;
      const daily = JSON.parse(f[dailyPath]!) as { records: Record<string, unknown>[] };
      daily.records = [
        ...daily.records,
        {
          record_id: "recD9", 小事项: "占位日常甲", 未完编号: "U-P-00003-001", 大事项: "",
          负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: [], 二级标签: [],
          进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: "2026-01-02T00:00:00.000+08:00",
        },
      ];
      f[dailyPath] = JSON.stringify(daily);
    };
    const base: TodaySpec = { view: "today", primary: null, who: "all", priority: false };
    const rAll = query(projSnap(patch), base) as TodayResult;
    const rAim = query(projSnap(patch), { ...base, priority: true }) as TodayResult;
    expect(rAll.fixed.some((x) => x.recordId === "recD9")).toBe(true);
    expect(rAim.fixed.some((x) => x.recordId === "recD9")).toBe(false);
  });
});

describe("a010 sameActId", () => {
  it("组#组#动作 与 组#动作 视为同一标记", () => {
    expect(sameActId("recR1#2", "recR1#recR1#2")).toBe(true);
    expect(sameActId("recR1#2", "recR1#3")).toBe(false);
    const doc: DayMarksDoc = {
      schema: "bigcase-day-marks/v1",
      seq: 1,
      marks: [{
        kind: "done", table: "routine", recordId: "recR1", actId: "recR1#recR1#2",
        time: "09:00", date: "2026-01-05", at: "2026-01-05T12:00:00.000Z", prev: {},
      }],
    };
    expect(findMark(doc, { table: "routine", recordId: "recR1", actId: "recR1#2", date: "2026-01-05" })).not.toBeNull();
  });
});
