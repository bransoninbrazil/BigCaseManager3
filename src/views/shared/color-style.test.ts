import { describe, it, expect } from "vitest";
import { primaryColor, primaryColorStyle } from "./color-style";

const KEYS = ["trip", "personal", "work", "course", "misc", "priority", "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"];

describe("primary-color", () => {
  it("合法 key", () => {
    for (const k of KEYS) {
      expect(primaryColor(k)).toBe(`var(--bcm2-color-${k})`);
    }
  });
  it("空串与未知", () => {
    expect(primaryColor("")).toBeUndefined();
    expect(primaryColor("nope")).toBeUndefined();
  });
  it("style 辅助", () => {
    const s = primaryColorStyle("trip");
    expect((s?.style as Record<string, string>)["--bcm2-c"]).toBe("var(--bcm2-color-trip)");
    expect(primaryColorStyle("")).toBeUndefined();
  });
  it("data-color 与 --bcm2-c 同时给出，空/未知都不写", () => {
    for (const k of KEYS) {
      const s = primaryColorStyle(k);
      expect(s?.["data-color"]).toBe(k);
      expect((s?.style as Record<string, string>)["--bcm2-c"]).toBe(`var(--bcm2-color-${k})`);
    }
    expect(primaryColorStyle("")).toBeUndefined();
    expect(primaryColorStyle("nope")).toBeUndefined();
    expect(primaryColorStyle("TRIP")).toBeUndefined();
  });
});
