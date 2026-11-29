import { describe, expect, it } from "vitest";
import { addDays, weekdayOf, monthWeeks, weekOf, visibleRange, shiftAnchor, rangeTitle } from "./contract";
import { FIXED_TODAY, MONTH_4, MONTH_5, MONTH_6 } from "./fixtures";

describe("addDays", () => {
  it("跨年加一天", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("跨月减一天", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("闰年二月加一天", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("weekdayOf", () => {
  it("周日为 0", () => {
    expect(weekdayOf("2026-11-15")).toBe(0);
  });
  it("周六为 6", () => {
    expect(weekdayOf("2026-11-21")).toBe(6);
  });
});

describe("monthWeeks", () => {
  it.each([MONTH_4, MONTH_5, MONTH_6])("月份 $year-$month 网格", (m) => {
    const w = monthWeeks(m.year, m.month, FIXED_TODAY);
    expect(w.length).toBe(m.rows);
    for (const row of w) {
      expect(row.length).toBe(7);
    }
    expect(w[0]?.[0]?.day).toBe(m.first);
    expect(w.at(-1)?.[6]?.day).toBe(m.last);
    for (const row of w) {
      expect(row[0]?.weekday).toBe(0);
    }
  });

  it("inMonth 与 isToday 标记", () => {
    const w = monthWeeks(MONTH_5.year, MONTH_5.month, FIXED_TODAY);
    const flat = w.flat();
    const nov1 = flat.find((d) => d.day === "2026-11-01");
    const dec1 = flat.find((d) => d.day === "2026-12-01");
    expect(nov1?.inMonth).toBe(true);
    expect(dec1?.inMonth).toBe(false);
    const todays = flat.filter((d) => d.isToday);
    expect(todays.length).toBe(1);
    expect(todays[0]?.day).toBe(FIXED_TODAY);
  });
});

describe("weekOf", () => {
  it("返回完整一周", () => {
    const w = weekOf("2026-11-18", FIXED_TODAY);
    expect(w.length).toBe(7);
    expect(w.map((d) => d.day)).toEqual([
      "2026-11-15",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
    ]);
    for (const d of w) {
      expect(d.inMonth).toBe(true);
    }
    const todays = w.filter((d) => d.isToday);
    expect(todays.length).toBe(1);
    expect(todays[0]?.day).toBe("2026-11-16");
  });
});

describe("visibleRange", () => {
  it("月视图范围", () => {
    expect(visibleRange("month", "2026-11-20")).toEqual({ from: "2026-11-01", to: "2026-12-05" });
  });
  it("周视图范围", () => {
    expect(visibleRange("week", "2026-11-18")).toEqual({ from: "2026-11-15", to: "2026-11-21" });
  });
});

describe("shiftAnchor", () => {
  it("月视图下月", () => {
    expect(shiftAnchor("month", "2026-12-20", 1)).toBe("2027-01-01");
  });
  it("月视图上月", () => {
    expect(shiftAnchor("month", "2026-01-10", -1)).toBe("2025-12-01");
  });
  it("周视图上一周", () => {
    expect(shiftAnchor("week", "2026-11-18", -1)).toBe("2026-11-11");
  });
});

describe("rangeTitle", () => {
  it("月标题", () => {
    expect(rangeTitle("month", "2026-11-20")).toBe("2026年11月");
  });
  it("周标题同月", () => {
    expect(rangeTitle("week", "2026-11-18")).toBe("2026年11月15日 – 11月21日");
  });
  it("周标题跨月", () => {
    expect(rangeTitle("week", "2026-12-30")).toBe("2026年12月27日 – 1月2日");
  });
});
