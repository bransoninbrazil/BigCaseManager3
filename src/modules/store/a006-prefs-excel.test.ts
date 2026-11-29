// a-006 ViewPrefs.excel，v 仍为 1；往返不丢 flow/today/calendar/routine/daily。
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, decodePrefs, encodePrefs } from "./prefs";

describe("a-006 ViewPrefs.excel", () => {
  it("缺字段回默认，不升 v，不丢已有页签偏好", () => {
    const d = decodePrefs({ v: 1 });
    expect(d.v).toBe(1);
    expect(d.excel).toEqual({ who: "all", status: "open", search: "", sort: null, filters: {} });
    expect(d.flow).toEqual(DEFAULT_PREFS.flow);
    expect(d.today).toEqual(DEFAULT_PREFS.today);
    expect(d.calendar).toEqual(DEFAULT_PREFS.calendar);
    expect(d.routine).toEqual(DEFAULT_PREFS.routine);
    expect(d.daily).toEqual(DEFAULT_PREFS.daily);
  });

  it("非法取值逐项回默认，合法 sort/filters/search/who/status 往返保留", () => {
    const d = decodePrefs({
      v: 1,
      excel: { who: "nope", status: "closed", search: 3, sort: { col: "bad", dir: "up" }, filters: "x" },
    });
    expect(d.excel).toEqual({ who: "all", status: "open", search: "", sort: null, filters: {} });
    const full = {
      ...DEFAULT_PREFS,
      excel: {
        who: "mine" as const,
        status: "done" as const,
        search: "底稿",
        sort: { col: "due" as const, dir: "desc" as const },
        filters: { status: ["进行中"], owners: ["负责人甲"] },
      },
    };
    const back = decodePrefs(encodePrefs(full));
    expect(back.v).toBe(1);
    expect(back.excel).toEqual(full.excel);
    expect(back.flow).toEqual(DEFAULT_PREFS.flow);
    expect(back.today).toEqual(DEFAULT_PREFS.today);
    expect(back.calendar).toEqual(DEFAULT_PREFS.calendar);
    expect(back.routine).toEqual(DEFAULT_PREFS.routine);
    expect(back.daily).toEqual(DEFAULT_PREFS.daily);
  });
});
