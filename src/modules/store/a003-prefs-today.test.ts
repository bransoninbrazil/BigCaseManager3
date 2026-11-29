// a-003 ViewPrefs.today：不升 v，缺字段/坏值回默认，encode 往返。
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, decodePrefs, encodePrefs } from "./contract";

const TODAY_DEFAULT = { primary: null, priority: false, who: "all" as const, bottomOpen: true };

describe("a-003 prefs today", () => {
  it("默认带 today：人员档全部、底部分区展开", () => {
    expect(DEFAULT_PREFS.today).toEqual(TODAY_DEFAULT);
  });
  it("旧的 v:1 没有 today 字段 → 补默认，不抛，不丢 flow", () => {
    const p = decodePrefs({ v: 1, flow: { who: "mine" }, tab: "flow" });
    expect(p.today).toEqual(TODAY_DEFAULT);
    expect(p.flow.who).toBe("mine");
    expect(p.tab).toBe("flow");
  });
  it("逐项校验：好的留下，坏的回默认", () => {
    const p = decodePrefs({ v: 1, today: { who: "others", bottomOpen: "yes", primary: "工作", priority: true } });
    expect(p.today).toEqual({ primary: "工作", priority: true, who: "others", bottomOpen: true });
  });
  it("encode → decode 原样（含 today）", () => {
    const full = {
      ...DEFAULT_PREFS,
      today: { primary: "个人" as string | null, priority: false, who: "mine" as const, bottomOpen: false },
    };
    expect(decodePrefs(encodePrefs(full))).toEqual(full);
  });
  it("encode→decode 往返保留 today 筛选和底部收起", () => {
    const today = { primary: "工作" as string | null, priority: true, who: "others" as const, bottomOpen: false };
    const full = { v: 1 as const, flow: DEFAULT_PREFS.flow, done: DEFAULT_PREFS.done, tab: "today", today };
    const back = decodePrefs(encodePrefs(full));
    expect(back.today).toEqual(today);
    expect(back.today?.bottomOpen).toBe(false);
    expect(back.today?.who).toBe("others");
    expect(back.today?.primary).toBe("工作");
    expect(back.today?.priority).toBe(true);
    expect(back.tab).toBe("today");
  });
});
