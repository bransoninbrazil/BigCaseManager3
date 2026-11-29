// a-005 无未完编号时，按「大事项」标题唯一命中未归档大事项来归组。
import { describe, expect, it } from "vitest";
import { parseDaily } from "./contract";

const pending = [
  {
    record_id: "recI20",
    标题: "税务-核对底稿",
    事项编号: "U-P-00001-002",
    层级: ["事项"],
    父事项: [{ id: "recC9" }],
  },
  {
    record_id: "recC9",
    标题: "年度税务",
    事项编号: "U-P-00001",
    层级: ["大事项"],
    父事项: [],
  },
  {
    record_id: "recC8",
    标题: "重名大事项",
    事项编号: "U-P-00008",
    层级: ["大事项"],
    父事项: [],
  },
  {
    record_id: "recC7",
    标题: "重名大事项",
    事项编号: "U-P-00007",
    层级: ["大事项"],
    父事项: [],
  },
];

describe("a-005 parseDaily 按大事项标题兜底归组", () => {
  it("未填未完编号、标题唯一时 caseId 为该大事项", () => {
    const r = parseDaily({
      record_id: "recD8", 小事项: "只挂大事项", 未完编号: "", 大事项: "年度税务",
      负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"],
    }, pending);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.caseId).toBe("recC9");
    expect(r.value.itemId).toBeNull();
    expect(r.value.caseTitle).toBe("年度税务");
  });
  it("标题重名或找不到则 caseId 仍为 null，保留原文", () => {
    const dup = parseDaily({
      record_id: "recD9", 小事项: "重名", 未完编号: "", 大事项: "重名大事项",
      负责人: [], 协助人: [], 当前状态: ["正常开展中"],
    }, pending);
    expect(dup.ok && dup.value.caseId).toBeNull();
    const miss = parseDaily({
      record_id: "recD0", 小事项: "无主", 未完编号: "", 大事项: "尚未建档的大事项",
      负责人: [], 协助人: [], 当前状态: ["正常开展中"],
    }, pending);
    expect(miss.ok && miss.value.caseId).toBeNull();
    expect(miss.ok && miss.value.caseTitle).toBe("尚未建档的大事项");
  });
});
