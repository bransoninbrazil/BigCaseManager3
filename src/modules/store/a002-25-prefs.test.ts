// a-002-25 视图偏好编解码（筛选/人员档持久化，PRD 3.2 末段）：坏值逐项回默认、不抛；存哪由界面层定。
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, decodePrefs, encodePrefs } from "./contract";

describe("a-002-25 prefs", () => {
  it("默认：人员档全部、状态档未完成", () => {
    expect(DEFAULT_PREFS.flow).toEqual({ primary: null, priority: false, who: "all", status: "open", secondary: null });
  });
  it("undefined / null / 坏 JSON 串 / 其它版本 → 默认，不抛", () => {
    for (const raw of [undefined, null, "{坏", 42, { v: 2, flow: { who: "mine" } }]) expect(decodePrefs(raw)).toEqual(DEFAULT_PREFS);
  });
  it("逐项校验：好的留下，坏的回默认", () => {
    const p = decodePrefs({ v: 1, flow: { who: "mine", status: "bad", primary: "工作", priority: "yes", secondary: 3 }, tab: "flow" });
    expect(p.flow).toEqual({ primary: "工作", priority: false, who: "mine", status: "open", secondary: null });
    expect(p.tab).toBe("flow");
    expect(p.done).toEqual(DEFAULT_PREFS.done);
  });
  it("encode → decode 原样（字符串也能解）", () => {
    const p = { ...DEFAULT_PREFS, flow: { ...DEFAULT_PREFS.flow, who: "others" as const, status: "done" as const, primary: "个人" }, tab: "trash" };
    expect(decodePrefs(encodePrefs(p))).toEqual(p);
    expect(decodePrefs(JSON.parse(encodePrefs(p)))).toEqual(p);
  });
  it("不改入参", () => {
    const raw = { v: 1, flow: { who: "mine" } };
    decodePrefs(raw);
    expect(raw).toEqual({ v: 1, flow: { who: "mine" } });
  });
});
