// a-003 recurrence：发生日按动作时区当地日；夹具日期已用日历算术算过真值再写入断言。不用真人名。
import { describe, expect, it } from "vitest";
import { DEFAULT_ZONE_PREF, ianaZone, nextDay, occurrenceDays } from "./contract";

const SP = "America/Sao_Paulo";
const CN = "Asia/Shanghai";

describe("a-003 recurrence ianaZone", () => {
  it("默认档是巴西", () => { expect(DEFAULT_ZONE_PREF).toBe("巴西"); });
  it("巴西 / 中国 / 越南 / 跟随系统", () => {
    expect(ianaZone("巴西", "Pacific/Auckland")).toBe("America/Sao_Paulo");
    expect(ianaZone("中国", "Pacific/Auckland")).toBe("Asia/Shanghai");
    expect(ianaZone("越南", "Pacific/Auckland")).toBe("Asia/Ho_Chi_Minh");
    expect(ianaZone("跟随系统", "America/Sao_Paulo")).toBe("America/Sao_Paulo");
    expect(ianaZone("跟随系统", "Asia/Shanghai")).toBe("Asia/Shanghai");
  });
  // 「墨西哥」默认 IANA 见 data-api-003 待定 Q3，本文件不断言其返回值。
});

describe("a-003 recurrence occurrenceDays", () => {
  it("每天：从 startDay 起，区间内每天都有，含两端", () => {
    expect(occurrenceDays({ kind: "daily" }, "2026-01-05", SP, "2026-01-05", "2026-01-08")).toEqual([
      "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08",
    ]);
  });
  it("每天：startDay 之前的区间日不出现", () => {
    expect(occurrenceDays({ kind: "daily" }, "2026-01-07", SP, "2026-01-05", "2026-01-08")).toEqual([
      "2026-01-07", "2026-01-08",
    ]);
  });
  it("工作日：2026-01-05（一）至 01-12，不含 10–11 六日（工作日=周一至周五，不含节假日）", () => {
    expect(occurrenceDays({ kind: "weekdays" }, "2026-01-01", SP, "2026-01-05", "2026-01-12")).toEqual([
      "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-12",
    ]);
  });
  it("每周二、四（ISO 2/4）：2026-01-05（一）至 01-20", () => {
    expect(occurrenceDays({ kind: "weekly", weekdays: [2, 4] }, "2026-01-05", SP, "2026-01-05", "2026-01-20")).toEqual([
      "2026-01-06", "2026-01-08", "2026-01-13", "2026-01-15", "2026-01-20",
    ]);
  });
  it("每 2 天：从 2026-01-05 起算到 01-15", () => {
    expect(occurrenceDays({ kind: "every", n: 2, unit: "day" }, "2026-01-05", SP, "2026-01-05", "2026-01-15")).toEqual([
      "2026-01-05", "2026-01-07", "2026-01-09", "2026-01-11", "2026-01-13", "2026-01-15",
    ]);
  });
  it("每 1 周：从 2026-01-05 起，同星期几，到 01-26", () => {
    expect(occurrenceDays({ kind: "every", n: 1, unit: "week" }, "2026-01-05", SP, "2026-01-05", "2026-01-26")).toEqual([
      "2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26",
    ]);
  });
  it("每 1 月：从 2026-01-05 起，保留日号，到 2026-04-05", () => {
    expect(occurrenceDays({ kind: "every", n: 1, unit: "month" }, "2026-01-05", SP, "2026-01-05", "2026-04-05")).toEqual([
      "2026-01-05", "2026-02-05", "2026-03-05", "2026-04-05",
    ]);
  });
  it("每月最后一天：2026-01 和 02（2026 非闰年）", () => {
    expect(occurrenceDays({ kind: "lastDayOfMonth" }, "2026-01-01", SP, "2026-01-01", "2026-03-01")).toEqual([
      "2026-01-31", "2026-02-28",
    ]);
  });
  it("每月第 5 个工作日：2026-01 为 01-07（1=周四、2=周五、5=周一、6=周二、7=周三）", () => {
    expect(occurrenceDays({ kind: "nthWorkday", n: 5 }, "2026-01-01", SP, "2026-01-01", "2026-01-31")).toEqual([
      "2026-01-07",
    ]);
  });
});

describe("a-003 recurrence nextDay", () => {
  it("默认最多往前看 5 年：fromDay 当天命中则返回当天", () => {
    expect(nextDay({ kind: "daily" }, "2026-01-05", SP, "2026-01-05")).toBe("2026-01-05");
  });
  it("每天：fromDay 已是发生日之后的日历日，返回该日（因每天都命中）", () => {
    expect(nextDay({ kind: "daily" }, "2026-01-05", SP, "2026-01-06")).toBe("2026-01-06");
  });
  it("每月最后一天：fromDay 2026-02-01 的下一次是 02-28", () => {
    expect(nextDay({ kind: "lastDayOfMonth" }, "2026-01-01", SP, "2026-02-01")).toBe("2026-02-28");
  });
  it("horizonYears=0 表示窗口只到 fromDay 当天：当天不命中则 null", () => {
    expect(nextDay({ kind: "lastDayOfMonth" }, "2020-01-01", SP, "2026-01-01", 0)).toBeNull();
  });
});

describe("a-003 recurrence 当地日（入参已是该区当地日，返回同样格式的日字符串）", () => {
  it("每天规则在不同 zone 参数下，同一当地日区间返回同一天字符串", () => {
    expect(occurrenceDays({ kind: "daily" }, "2026-01-05", CN, "2026-01-05", "2026-01-05")).toEqual(["2026-01-05"]);
    expect(occurrenceDays({ kind: "daily" }, "2026-01-05", SP, "2026-01-05", "2026-01-05")).toEqual(["2026-01-05"]);
  });
});
