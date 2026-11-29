import { describe, expect, it } from "vitest";
import { assignColorKeys, colorKeyOf, COLOR_PALETTE } from "./contract";
const ORDER = ["行程", "个人", "工作", "课程", "其他"];
describe("一级颜色键", () => {
  it("旧插件已有的一级沿用旧键", () =>
    expect(assignColorKeys(ORDER)).toEqual({ 行程: "trip", 个人: "personal", 工作: "work", 课程: "course", 其他: "misc" }));
  it("新一级按 categories 顺序下标取调色板，多于调色板循环，结果稳定", () => {
    const extra = Array.from({ length: 10 }, (_, i) => `新一级${i}`);
    const order = [...ORDER, ...extra];
    const keys = assignColorKeys(order);
    expect(keys["新一级0"]).toBe(COLOR_PALETTE[5 % COLOR_PALETTE.length]);
    expect(keys["新一级3"]).toBe(COLOR_PALETTE[8 % COLOR_PALETTE.length]);
    expect(keys["新一级9"]).toBe(COLOR_PALETTE[14 % COLOR_PALETTE.length]);
    expect(assignColorKeys(order)).toEqual(keys);
  });
  it("重点 行用 sl；反例：未知一级给空串", () => {
    const keys = assignColorKeys(ORDER);
    expect(colorKeyOf(keys, "工作", " 重点 ")).toBe("priority");
    expect(colorKeyOf(keys, "工作", "乙公司")).toBe("work");
    expect(colorKeyOf(keys, "不存在", "")).toBe("");
  });
});
