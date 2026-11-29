// a-003-01 补测（不改 recurrence.test.ts）：ISO 周日、第5个星期几跳过、月末夹日、墨西哥 IANA、动作时区换算到设备日。
import { describe, expect, it } from "vitest";
import { createTimezone } from "../timezone/contract";
import { ianaZone, occurrenceDays, toDeviceDay } from "./contract";

const SP = "America/Sao_Paulo";
const CN = "Asia/Shanghai";
const clock = createTimezone({ now: () => new Date("2026-01-05T15:00:00.000Z"), deviceTimeZone: SP });

describe("a-003-01b weekly ISO 7 = 周日（磁盘 weekly_6 解析后就是这个，本文件不读磁盘 kind）", () => {
  it("2026-01-05（一）至 01-12，只含周日 01-11，不含周六 01-10", () => {
    expect(occurrenceDays({ kind: "weekly", weekdays: [7] }, "2026-01-01", SP, "2026-01-05", "2026-01-12")).toEqual([
      "2026-01-11",
    ]);
  });
});

describe("a-003-01b nthWeekday：第 5 个不存在则跳过该月", () => {
  it("2026-01、02 没有第 5 个周一则跳过；下一个有的是 2026-03-30", () => {
    expect(occurrenceDays({ kind: "nthWeekday", n: 5, weekday: 1 }, "2026-01-01", SP, "2026-01-01", "2026-03-31")).toEqual([
      "2026-03-30",
    ]);
  });
  it("2026-02 单独区间内第 5 个周一 → 空数组", () => {
    expect(occurrenceDays({ kind: "nthWeekday", n: 5, weekday: 1 }, "2026-01-01", SP, "2026-02-01", "2026-02-28")).toEqual([]);
  });
  it("2026-01 第 2 个周三是 01-14", () => {
    expect(occurrenceDays({ kind: "nthWeekday", n: 2, weekday: 3 }, "2026-01-01", SP, "2026-01-01", "2026-01-31")).toEqual([
      "2026-01-14",
    ]);
  });
});

describe("a-003-01b 每 N 月：没有该日号则夹到月末", () => {
  it("从 2026-01-31 每 1 月，到 04-30：01-31、02-28、03-31、04-30", () => {
    expect(occurrenceDays({ kind: "every", n: 1, unit: "month" }, "2026-01-31", SP, "2026-01-31", "2026-04-30")).toEqual([
      "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30",
    ]);
  });
});

describe("a-003-01b ianaZone 墨西哥（已定）", () => {
  it("墨西哥 → America/Mexico_City", () => {
    expect(ianaZone("墨西哥", "Pacific/Auckland")).toBe("America/Mexico_City");
  });
});

describe("a-003-01b toDeviceDay 动作时区 → 设备时区", () => {
  it("中国 2026-01-06 09:00 换到圣保罗是 01-05", () => {
    expect(toDeviceDay("2026-01-06", "09:00", CN, SP, clock)).toBe("2026-01-05");
  });
  it("没有时刻则不换算，返回动作当地日原样（不要按 00:00 换，以免错到前一天）", () => {
    expect(toDeviceDay("2026-01-06", null, CN, SP, clock)).toBe("2026-01-06");
  });
  it("同一区有时刻，当地日不变", () => {
    expect(toDeviceDay("2026-01-05", "18:00", SP, SP, clock)).toBe("2026-01-05");
  });
});
