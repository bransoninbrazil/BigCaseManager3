// a-005 ViewPrefs.routine / daily，v 仍为 1；往返不丢 calendar/today。
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, decodePrefs, encodePrefs } from "./prefs";

describe("a-005 ViewPrefs.routine / daily", () => {
  it("缺字段回默认，不升 v，往返保留筛选", () => {
    const d = decodePrefs({ v: 1 });
    expect(d.v).toBe(1);
    expect(d.routine).toEqual({ primary: null });
    expect(d.daily).toEqual({ primary: null, status: "open" });
    const full = {
      ...DEFAULT_PREFS,
      routine: { primary: "工作" as string | null },
      daily: { primary: "个人" as string | null, status: "done" as const },
    };
    const back = decodePrefs(encodePrefs(full));
    expect(back.v).toBe(1);
    expect(back.routine).toEqual({ primary: "工作" });
    expect(back.daily).toEqual({ primary: "个人", status: "done" });
    expect(back.calendar).toEqual(DEFAULT_PREFS.calendar);
    expect(back.today).toEqual(DEFAULT_PREFS.today);
  });
  it("encode 后再 decode，routine/daily 筛选仍在（模拟重载）", () => {
    const full = {
      ...DEFAULT_PREFS,
      routine: { primary: "工作" as string | null },
      daily: { primary: "个人" as string | null, status: "all" as const },
    };
    const stored = encodePrefs(full);
    const reloaded = decodePrefs(JSON.parse(stored));
    expect(reloaded.v).toBe(1);
    expect(reloaded.routine).toEqual({ primary: "工作" });
    expect(reloaded.daily).toEqual({ primary: "个人", status: "all" });
  });
});
