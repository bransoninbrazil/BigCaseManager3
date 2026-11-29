// a-004 ViewPrefs.calendar：不升 v，缺字段/坏值回默认，encode 往返保留比例和月周、底部收起。
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, decodePrefs, encodePrefs } from "./contract";

const CAL_DEFAULT = { who: "all" as const, mode: "month" as const, scale: "max" as const, bottomOpen: true };

describe("a-004 prefs calendar", () => {
  it("默认带 calendar：人员档全部、月视图、Max、下区展开", () => {
    expect(DEFAULT_PREFS.calendar).toEqual(CAL_DEFAULT);
    expect(DEFAULT_PREFS.v).toBe(1);
  });
  it("旧的 v:1 没有 calendar 字段 → 补默认，不抛，不丢 flow / today", () => {
    const p = decodePrefs({ v: 1, flow: { who: "mine" }, tab: "flow" });
    expect(p.calendar).toEqual(CAL_DEFAULT);
    expect(p.flow.who).toBe("mine");
    expect(p.tab).toBe("flow");
    expect(p.v).toBe(1);
  });
  it("逐项校验：好的留下，坏的回默认", () => {
    const p = decodePrefs({ v: 1, calendar: { who: "others", mode: "week", scale: "yes", bottomOpen: "no" } });
    expect(p.calendar).toEqual({ who: "others", mode: "week", scale: "max", bottomOpen: true });
  });
  it("encode→decode 往返保留 calendar 筛选、周视图、80% 和底部收起；v 仍为 1", () => {
    const calendar = { who: "mine" as const, mode: "week" as const, scale: "80" as const, bottomOpen: false };
    const full = { ...DEFAULT_PREFS, tab: "calendar", calendar };
    const back = decodePrefs(encodePrefs(full));
    expect(back.v).toBe(1);
    expect(back.calendar).toEqual(calendar);
    expect(back.tab).toBe("calendar");
  });
});
