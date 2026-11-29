import { describe, it, expect } from "vitest";
import { formatZoneHeader } from "./tz-label";

describe("tz-label", () => {
  it("formatZoneHeader", () => {
    expect(formatZoneHeader("America/Sao_Paulo", "巴西")).toBe("巴西时间");
    expect(formatZoneHeader("Europe/Paris", "Europe/Paris")).toBe("Europe/Paris");
  });
});
