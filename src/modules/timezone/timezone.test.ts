import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
import { createTimezone } from "./contract";
it("timezone 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

it("storageIso/storageDay 按上海墙钟投影", () => {
  const tz = createTimezone();
  const at = new Date("2026-01-05T15:00:00Z");
  expect(tz.storageIso(at)).toBe("2026-01-05T23:00:00.000+08:00");
  expect(tz.storageDay(at)).toBe("2026-01-05");
  expect(tz.storageDay(new Date("2026-01-05T16:30:00Z"))).toBe("2026-01-06");
});

it("fromLocal 把圣保罗墙钟转成存储 ISO", () => {
  const tz = createTimezone();
  const ok = tz.fromLocal("2026-01-05", "12:00", "America/Sao_Paulo");
  expect(ok.ok).toBe(true);
  if (ok.ok) expect(ok.iso).toBe("2026-01-05T23:00:00.000+08:00");
  expect(tz.fromLocal("2026-01-05", "12:00", "Not/AZone").ok).toBe(false);
});

it("formatLocal 按目标时区格式化", () => {
  const tz = createTimezone();
  expect(tz.formatLocal("2026-01-06T09:00:00.000+08:00", "America/Sao_Paulo", "datetime")).toBe(
    "2026-01-05 22:00",
  );
});
