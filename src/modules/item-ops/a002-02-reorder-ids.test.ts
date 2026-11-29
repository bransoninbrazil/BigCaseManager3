// a-002-02 reorderIds（纯函数）：case-order ids 重排；只增不删（data-api-002 §1.2、A 默认 14）。fallbackIds = 0.0.1 默认视图大事项顺序（+未出现的按表序）。
import { describe, expect, it } from "vitest";
import { reorderIds } from "./contract";

const ALL = ["C1", "C2", "C3"];
describe("a-002-02 reorderIds", () => {
  it("C3 放到 C2 前", () => { expect(reorderIds(["C2", "C1", "C3"], ALL, "C3", "C2")).toEqual(["C3", "C2", "C1"]); });
  it("beforeCaseId=null → 放末尾", () => { expect(reorderIds(["C2", "C1", "C3"], ALL, "C2", null)).toEqual(["C1", "C3", "C2"]); });
  it("current 为空：先按 fallbackIds 补齐再移动", () => { expect(reorderIds([], ALL, "C3", "C1")).toEqual(["C3", "C1", "C2"]); });
  it("current（seed）缺的大事项按 fallbackIds 顺序追加在后", () => { expect(reorderIds(["C2"], ALL, "C2", null)).toEqual(["C1", "C3", "C2"]); });
  it("已不存在的 id 保留不删", () => { expect(reorderIds(["Cx", "C2"], ["C1", "C2"], "C1", "C2")).toEqual(["Cx", "C1", "C2"]); });
  it("caseId === beforeCaseId → 顺序不变", () => { expect(reorderIds(["C2", "C1", "C3"], ALL, "C1", "C1")).toEqual(["C2", "C1", "C3"]); });
  it("seed 顺序优先于 fallbackIds（seed [C3,C1]、fallback [C1,C2,C3]，C2 放末尾 → [C3,C1,C2]）", () => {
    expect(reorderIds(["C3", "C1"], ALL, "C2", null)).toEqual(["C3", "C1", "C2"]);
  });
  it("不改入参", () => {
    const cur = ["C2", "C1", "C3"]; reorderIds(cur, ALL, "C3", "C2");
    expect(cur).toEqual(["C2", "C1", "C3"]);
  });
});
