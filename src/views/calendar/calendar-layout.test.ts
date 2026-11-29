import { describe, expect, it } from "vitest";
import { bottomTitle, cellEntries, legendOf, movedDue, nextFixedTime } from "./calendar-layout";
import type { CalendarEntryVM, CalendarFixedVM } from "./calendar-port";
import { createRealClock, emptyOptions } from "../shared/testing";

const e = (key: string, title: string, done = false): CalendarEntryVM => ({ key, source: "item", recordId: key, title, colorKey: "work", due: "2026-11-10", done, draggable: true });
const f = (rowId: string, time: string | null): CalendarFixedVM => ({ rowId, kind: "routine", recordId: rowId, actId: null, title: "甲公司周会", primary: "工作", secondary: "甲公司", colorKey: "", owners: [], time, zone: null, mark: null, rule: "每周一", startDay: null });

describe("cellEntries", () => {
  it("week 未完成在前、已完成在后，各自保持原序，不去重", () => {
    const input = [e("a", "甲", true), e("b", "乙"), e("c", "甲"), e("d", "乙")];
    expect(cellEntries(input, "week").map((x) => x.key)).toEqual(["b", "c", "d", "a"]);
  });

  it("month 同名不同条全部保留（不按 title 去重）", () => {
    const input = [e("a", "甲", true), e("b", "乙"), e("c", "甲"), e("d", "乙")];
    expect(cellEntries(input, "month").map((x) => x.key)).toEqual(["b", "c", "d", "a"]);
  });

  it("month 按 source:recordId 去重，保留排序后第一条", () => {
    const input = [e("a", "甲"), { ...e("a2", "甲"), recordId: "a" }, { ...e("a3", "甲"), recordId: "a", source: "case" as const }];
    expect(cellEntries(input, "month").map((x) => x.key)).toEqual(["a", "a3"]);
    expect(cellEntries(input, "week").map((x) => x.key)).toEqual(["a", "a2", "a3"]);
  });
});

describe("nextFixedTime", () => {
  it("取 time 非 null 的最小值", () => {
    expect(nextFixedTime([f("1", "14:00"), f("2", null), f("3", "08:30")], null)).toBe("08:30");
  });

  it("after 非 null 时只看 time >= after", () => {
    expect(nextFixedTime([f("1", "14:00"), f("2", null), f("3", "08:30")], "09:00")).toBe("14:00");
    expect(nextFixedTime([f("1", "14:00"), f("2", null), f("3", "08:30")], "15:00")).toBeNull();
  });

  it("空数组返回 null", () => {
    expect(nextFixedTime([], null)).toBeNull();
  });
});

describe("bottomTitle", () => {
  it("collapsed 且有下一个时间时带 HH:mm", () => {
    expect(bottomTitle(true, "08:30")).toBe("例行·日常 · 下一个 08:30");
  });

  it("未收起时只有标题", () => {
    expect(bottomTitle(false, "08:30")).toBe("例行·日常");
  });

  it("collapsed 但无下一个时间时只有标题", () => {
    expect(bottomTitle(true, null)).toBe("例行·日常");
  });
});

describe("legendOf", () => {
  it("primaries 依次 + 重点", () => {
    expect(
      legendOf(emptyOptions({ primaries: ["行程", "工作"], primaryColors: { 行程: "trip", 工作: "work" }, priorityColorKey: "c3" })),
    ).toEqual([
      { label: "行程", colorKey: "trip" },
      { label: "工作", colorKey: "work" },
      { label: "重点", colorKey: "c3" },
    ]);
  });

  it("priorityColorKey 为空时只有 primaries", () => {
    expect(
      legendOf(emptyOptions({ primaries: ["行程", "工作"], primaryColors: { 行程: "trip", 工作: "work" }, priorityColorKey: "" })),
    ).toEqual([
      { label: "行程", colorKey: "trip" },
      { label: "工作", colorKey: "work" },
    ]);
  });

  it("primaryColors 缺某一级时 colorKey 为 空串", () => {
    expect(
      legendOf(emptyOptions({ primaries: ["行程", "工作"], primaryColors: { 行程: "trip" }, priorityColorKey: "" })),
    ).toEqual([
      { label: "行程", colorKey: "trip" },
      { label: "工作", colorKey: "" },
    ]);
  });
});

describe("movedDue", () => {
  it("null 或无 T 时只写日期", () => {
    const clock = createRealClock();
    expect(movedDue(null, "2026-11-20", clock)).toEqual({ ok: true, due: "2026-11-20" });
    expect(movedDue("2026-11-10", "2026-11-03", clock)).toEqual({ ok: true, due: "2026-11-03" });
  });

  it("保留设备时区原时刻（上海）", () => {
    const clock = createRealClock();
    expect(movedDue("2026-11-10T09:30:00.000+08:00", "2026-11-20", clock)).toEqual({ ok: true, due: "2026-11-20T01:30:00.000Z" });
  });

  it("保留设备时区原时刻（圣保罗）", () => {
    const sp = createRealClock({ tz: "America/Sao_Paulo" });
    expect(movedDue("2026-11-10T09:30:00.000+08:00", "2026-11-20", sp)).toEqual({ ok: true, due: "2026-11-21T01:30:00.000Z" });
  });
});
