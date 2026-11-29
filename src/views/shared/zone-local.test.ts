import { describe, expect, it } from "vitest";
import { createRealClock } from "./testing";
import { localTimeOn, zoneLocal } from "./zone-local";

const tz = "America/Sao_Paulo";
const clock = createRealClock({ tz });
const SH = { time: "17:30", zone: "Asia/Shanghai" };

describe("localTimeOn", () => {
  it("converts Shanghai time to Sao Paulo local time", () => {
    expect(localTimeOn(SH, "2026-01-04", clock, tz)).toBe("06:30");
  });

  it("handles cross-day conversion", () => {
    expect(
      localTimeOn({ time: "05:00", zone: "Asia/Shanghai" }, "2026-01-04", clock, tz),
    ).toBe("18:00");
  });

  it("treats null zone as device zone and null time as null", () => {
    expect(localTimeOn({ time: "09:00", zone: null }, "2026-01-04", clock, tz)).toBe("09:00");
    expect(localTimeOn({ time: "09:00", zone: tz }, "2026-01-04", clock, tz)).toBe("09:00");
    expect(localTimeOn({ time: null, zone: "Asia/Shanghai" }, "2026-01-04", clock, tz)).toBeNull();
  });
});

describe("zoneLocal", () => {
  it("returns zone name and local time", () => {
    expect(zoneLocal(SH, "2026-01-04", clock, tz)).toEqual({ name: "中国", local: "06:30" });
  });

  it("returns null when zone is device zone or null", () => {
    expect(zoneLocal({ time: "09:00", zone: tz }, "2026-01-04", clock, tz)).toBeNull();
    expect(zoneLocal({ time: "09:00", zone: null }, "2026-01-04", clock, tz)).toBeNull();
  });
});

describe("localTimeOn with localDay", () => {
  it("uses the data layer's local day instead of guessing", () => {
    expect(localTimeOn({ time: "08:00", zone: "Asia/Shanghai", localDay: "2026-01-05" }, "2026-01-04", clock, tz)).toBe("21:00");
    expect(localTimeOn({ ...SH, localDay: "2026-01-05" }, "2026-01-05", clock, tz)).toBe("06:30");
  });

  it("falls back to the guess when localDay is null", () => {
    expect(localTimeOn({ ...SH, localDay: null }, "2026-01-04", clock, tz)).toBe("06:30");
  });
});
