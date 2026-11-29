import { describe, it, expect } from "vitest";
import { decodePrefs } from "../../modules/store/contract";
import { PREFS_KEY, type PrefsStorage } from "../flow/flow-state";
import { createTodayPrefs, DEFAULT_TODAY_PREFS } from "./today-prefs";

function memory(initial?: string): PrefsStorage & { saved: string[] } {
  let data: unknown = initial;
  const saved: string[] = [];
  return {
    saved,
    load: (key) => (key === PREFS_KEY ? data : undefined),
    save: (key, value) => { if (key === PREFS_KEY) { data = value; saved.push(value); } },
  };
}

describe("createTodayPrefs", () => {
  it("默认值：全部、无一级、底部展开", () => {
    expect(DEFAULT_TODAY_PREFS).toEqual({ primary: null, priority: false, who: "all", bottomOpen: true });
    expect(createTodayPrefs().get()).toEqual(DEFAULT_TODAY_PREFS);
    expect(createTodayPrefs(memory()).get()).toEqual(DEFAULT_TODAY_PREFS);
  });

  it("没有存储时只改内存", () => {
    const p = createTodayPrefs();
    expect(p.set({ who: "others" })).toEqual({ ...DEFAULT_TODAY_PREFS, who: "others" });
    expect(p.set({ bottomOpen: false })).toEqual({ ...DEFAULT_TODAY_PREFS, who: "others", bottomOpen: false });
    expect(p.get()).toEqual({ ...DEFAULT_TODAY_PREFS, who: "others", bottomOpen: false });
  });

  it("保存时写同一个键，保留未完事项页的偏好", () => {
    const flow = { primary: "工作", priority: false, who: "mine", status: "open", secondary: "甲公司" };
    const m = memory(JSON.stringify({ v: 1, flow, done: { primary: null, priority: false, who: "all" }, tab: "flow" }));
    const p = createTodayPrefs(m);
    p.set({ who: "others" });
    expect(m.saved.length).toBe(1);
    const back = decodePrefs(m.saved[0]);
    expect(back.flow).toEqual(flow);
    expect(back.tab).toBe("flow");
  });

  it("重开后记住筛选与底部展开", () => {
    const m = memory();
    createTodayPrefs(m).set({ who: "mine", primary: "个人", bottomOpen: false });
    expect(createTodayPrefs(m).get()).toEqual({ primary: "个人", priority: false, who: "mine", bottomOpen: false });
  });
});
