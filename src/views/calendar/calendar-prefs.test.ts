import { describe, expect, it } from "vitest";
import { createCalendarPrefs, DEFAULT_CALENDAR_PREFS, type CalendarPrefs, type CalendarPrefsStorage } from "./calendar-prefs";

function memory(initial: unknown = undefined): CalendarPrefsStorage & { saved: CalendarPrefs[] } {
  let data: unknown = initial;
  const saved: CalendarPrefs[] = [];
  return {
    saved,
    load: () => data,
    save: (p) => {
      saved.push(p);
      data = p;
    },
  };
}

describe("createCalendarPrefs", () => {
  it("无 storage 时使用默认值，set 合并并返回", () => {
    const prefs = createCalendarPrefs();
    expect(prefs.get()).toEqual(DEFAULT_CALENDAR_PREFS);
    expect(prefs.set({ scale: "80" })).toEqual({
      who: "all",
      scale: "80",
      mode: "month",
      bottomOpen: true,
    });
  });

  it("有 storage 时 set 保存全量，重开记住", () => {
    const m = memory();
    const prefs = createCalendarPrefs(m);
    prefs.set({ mode: "week" });
    expect(m.saved).toHaveLength(1);
    expect(m.saved[0]).toEqual({
      who: "all",
      scale: "max",
      mode: "week",
      bottomOpen: true,
    });
    expect(createCalendarPrefs(m).get().mode).toBe("week");
  });

  it("读入合法字段", () => {
    const m = memory({ who: "mine", scale: "80", mode: "week", bottomOpen: false });
    expect(createCalendarPrefs(m).get()).toEqual({
      who: "mine",
      scale: "80",
      mode: "week",
      bottomOpen: false,
    });
  });

  it("非法值与非对象忽略，回退默认", () => {
    const bad = memory({ who: "boss", scale: 50, mode: "day", bottomOpen: "no", extra: 1 });
    expect(createCalendarPrefs(bad).get()).toEqual(DEFAULT_CALENDAR_PREFS);
    expect(createCalendarPrefs(memory("坏数据")).get()).toEqual(DEFAULT_CALENDAR_PREFS);
    expect(createCalendarPrefs(memory(null)).get()).toEqual(DEFAULT_CALENDAR_PREFS);
  });
});
