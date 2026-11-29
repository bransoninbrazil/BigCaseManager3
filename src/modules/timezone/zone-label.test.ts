import { describe, expect, it } from "vitest";
import { createTimezone, ZONE_COUNTRY } from "./contract";
const tz = () => createTimezone({ now: () => new Date("2026-01-05T15:00:00.000Z"), deviceTimeZone: "America/Sao_Paulo" });
describe("zoneLabel（B 需求单 §6）", () => {
  it.each([
    ["America/Sao_Paulo", "巴西"], ["America/Manaus", "巴西"], ["America/Noronha", "巴西"], ["Brazil/East", "巴西"],
    ["America/Mexico_City", "墨西哥"], ["America/Tijuana", "墨西哥"], ["America/Cancun", "墨西哥"],
    ["Asia/Shanghai", "中国"], ["Asia/Urumqi", "中国"], ["PRC", "中国"],
    ["Asia/Ho_Chi_Minh", "越南"], ["Asia/Saigon", "越南"],
  ])("%s → %s", (zone, label) => expect(tz().zoneLabel(zone)).toBe(label));
  it("反例：其他国家返回 IANA 名原样", () => {
    expect(tz().zoneLabel("Europe/London")).toBe("Europe/London");
    expect(tz().zoneLabel("America/New_York")).toBe("America/New_York");
  });
  it("表里每个区都是合法 IANA 名，且四国齐全", () => {
    expect(new Set(Object.values(ZONE_COUNTRY))).toEqual(new Set(["巴西", "墨西哥", "中国", "越南"]));
    for (const z of Object.keys(ZONE_COUNTRY)) expect(() => new Intl.DateTimeFormat("en", { timeZone: z })).not.toThrow();
  });
});
