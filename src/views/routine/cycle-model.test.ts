import { describe, expect, it } from "vitest";
import {
  DEFAULT_DRAFT,
  cycleLabel,
  draftFromRule,
  prefOfZone,
  ruleFromDraft,
  snapStartDay,
  validateCycle,
  zoneOfPref,
} from "./cycle-model";

describe("ruleFromDraft", () => {
  it("maps presets to rules", () => {
    expect(ruleFromDraft({ ...DEFAULT_DRAFT, preset: "sunday" })).toEqual({
      kind: "weekly",
      weekdays: [7],
    });
    expect(ruleFromDraft({ ...DEFAULT_DRAFT, preset: "month1" })).toEqual({
      kind: "every",
      n: 1,
      unit: "month",
    });
    expect(
      ruleFromDraft({ preset: "every", n: 1, unit: "week", weekdays: [5, 1, 1] }),
    ).toEqual({ kind: "weekly", weekdays: [1, 5] });
    expect(
      ruleFromDraft({ preset: "every", n: 3, unit: "day", weekdays: [] }),
    ).toEqual({ kind: "every", n: 3, unit: "day" });
    expect(ruleFromDraft({ ...DEFAULT_DRAFT, preset: "nthWorkday", n: 2 })).toEqual({
      kind: "nthWorkday",
      n: 2,
    });
    expect(ruleFromDraft({ ...DEFAULT_DRAFT, preset: "lastDay" })).toEqual({
      kind: "lastDayOfMonth",
    });
    expect(ruleFromDraft({ ...DEFAULT_DRAFT, preset: "once" })).toEqual({ kind: "once" });
  });
});

describe("draftFromRule", () => {
  it("round-trips rules", () => {
    const rules = [
      { kind: "daily" },
      { kind: "weekdays" },
      { kind: "weekly", weekdays: [7] },
      { kind: "weekly", weekdays: [1, 3] },
      { kind: "every", n: 2, unit: "month" },
      { kind: "every", n: 1, unit: "month" },
      { kind: "nthWorkday", n: 3 },
      { kind: "lastDayOfMonth" },
      { kind: "once" },
    ] as const;
    for (const r of rules) {
      expect(ruleFromDraft(draftFromRule(r))).toEqual(r);
    }
    expect(draftFromRule({ kind: "every", n: 1, unit: "month" }).preset).toBe("month1");
  });
});

describe("validateCycle", () => {
  it("reports errors and accepts default", () => {
    expect(validateCycle({ preset: "every", n: 0, unit: "day", weekdays: [] })).toBe(
      "间隔须为 1–999 的整数",
    );
    expect(validateCycle({ preset: "nthWorkday", n: 24, unit: "day", weekdays: [] })).toBe(
      "第 N 个工作日须为 1–23",
    );
    expect(validateCycle({ preset: "every", n: 2, unit: "week", weekdays: [1] })).toBe(
      "多选星期只支持每 1 周",
    );
    expect(validateCycle(DEFAULT_DRAFT)).toBeNull();
  });
});

describe("cycleLabel", () => {
  it("labels rules", () => {
    expect(cycleLabel({ kind: "weekly", weekdays: [1, 3] })).toBe("每周一、三");
    expect(cycleLabel({ kind: "every", n: 2, unit: "week" })).toBe("每 2 周");
    expect(cycleLabel({ kind: "every", n: 1, unit: "day" })).toBe("每天");
    expect(cycleLabel({ kind: "nthWorkday", n: 1 })).toBe("每月第 1 个工作日");
    expect(cycleLabel({ kind: "lastDayOfMonth" })).toBe("每月最后一天");
    expect(cycleLabel({ kind: "once" })).toBe("仅一次");
  });
});

describe("snapStartDay", () => {
  it("snaps month1 to first of month", () => {
    expect(snapStartDay({ ...DEFAULT_DRAFT, preset: "month1" }, "2026-12-15")).toBe(
      "2027-01-01",
    );
    expect(snapStartDay({ ...DEFAULT_DRAFT, preset: "month1" }, "2026-03-01")).toBe(
      "2026-03-01",
    );
    expect(snapStartDay({ ...DEFAULT_DRAFT, preset: "daily" }, "2026-03-15")).toBe(
      "2026-03-15",
    );
  });
});

describe("timezone prefs", () => {
  it("maps prefs to zones and back", () => {
    expect(zoneOfPref("墨西哥")).toBe("America/Mexico_City");
    expect(zoneOfPref("跟随系统")).toBeNull();
    expect(prefOfZone("Asia/Ho_Chi_Minh")).toBe("越南");
    expect(prefOfZone("system")).toBe("跟随系统");
    expect(prefOfZone(null)).toBe("跟随系统");
  });
});
