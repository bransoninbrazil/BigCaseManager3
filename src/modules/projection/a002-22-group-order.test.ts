// a-002-22 flow 组序（按 B 回复 21:1x 修订）：
// 缺 case-order.json → 与 0.0.1 完全一致（排序后行首次出现顺序，未挂大事项组不强制排最后）；
// 有文件 → ids 里的大事项组按 ids 在前，其余组（新大事项、未挂大事项组）保持 0.0.1 相对顺序接在后面。
import { describe, expect, it } from "vitest";
import type { FlowResult, FlowSpec } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { IDS, ROOT } from "../../../tests/fixtures/bc";

const spec = (status: FlowSpec["status"], who: FlowSpec["who"]): FlowSpec => ({ view: "flow", primary: null, priority: false, who, status });
const keys = (r: FlowResult) => r.groups.map((g) => g.key);
const setOrder = (ids: string[] | null) => (f: Record<string, string>) => {
  const p = `${ROOT}/case-order.json`;
  if (ids === null) delete f[p]; else f[p] = JSON.stringify({ schema: "bigcase-case-order/v1", seq: 2, ids });
};
const flowKeys = (ids: string[] | null, status: FlowSpec["status"] = "all", who: FlowSpec["who"] = "all") => keys(query(projSnap(setOrder(ids)), spec(status, who)) as FlowResult);
const C1 = "工作|甲公司事项|recC1", C2 = "工作|重点|recC2", C3 = "个人|家务|recC3", NONE = "工作|乙公司|none";

/** 0.0.1（92ea74f buildGroups）在本夹具、缺 case-order.json 时的组序 golden。 */
const GOLDEN_001: Record<string, string[]> = {
  "open/all": [C1, NONE, C2, C3], "open/mine": [NONE, C1, C2, C3], "open/others": [C1, C3],
  "done/all": [C1, C2, C3], "done/mine": [C1, C2, C3], "done/others": [],
  "all/all": [C1, NONE, C2, C3], "all/mine": [NONE, C1, C2, C3], "all/others": [C1, C3],
};

describe("a-002-22 group order", () => {
  it.each(Object.entries(GOLDEN_001))("缺文件时组序与 0.0.1 golden 完全一致：%s", (k, expected) => {
    const [status, who] = k.split("/") as [FlowSpec["status"], FlowSpec["who"]];
    expect(flowKeys(null, status, who)).toEqual(expected);
  });
  it("夹具 ids [C2,C1,C3] → C2、C1、C3，未挂大事项组接在后", () => {
    expect(flowKeys([IDS.C2, IDS.C1, IDS.C3])).toEqual([C2, C1, C3, NONE]);
  });
  it("ids [C3,C1,C2] → 跟着变", () => {
    expect(flowKeys([IDS.C3, IDS.C1, IDS.C2])).toEqual([C3, C1, C2, NONE]);
  });
  it("ids 只含 C3 → C3 在前，其余组保持 0.0.1 相对顺序（C1、未挂、C2）", () => {
    expect(flowKeys([IDS.C3])).toEqual([C3, C1, NONE, C2]);
  });
  it("ids 里有已不存在的大事项 → 忽略", () => {
    expect(flowKeys(["recGone", IDS.C2])).toEqual([C2, C1, NONE, C3]);
  });
  it("「我的」档：ids [C2] → C2 在前，其余按 0.0.1「我的」顺序（未挂、C1、C3）", () => {
    expect(flowKeys([IDS.C2], "open", "mine")).toEqual([C2, NONE, C1, C3]);
  });
});
