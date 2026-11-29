// a-003 schema 日常解析。编号/标题用假数据；人名只用「负责人甲」，不用原 JSON 真名。
import { describe, expect, it } from "vitest";
import { parseDaily } from "./contract";

const pending = [
  {
    record_id: "recI20",
    标题: "税务-核对底稿",
    事项编号: "U-P-00001-002",
    层级: ["事项"],
    父事项: [{ id: "recC9" }],
    状态: ["进行中"],
  },
  {
    record_id: "recC9",
    标题: "年度税务",
    事项编号: "U-P-00001",
    层级: ["大事项"],
    父事项: [],
  },
];

function daily(over: Record<string, unknown> = {}) {
  return {
    record_id: "recD1",
    小事项: "税务-核对底稿",
    未完编号: "U-P-00001-002",
    大事项: "年度税务",
    负责人: ["负责人甲"],
    协助人: [],
    当前状态: ["正常开展中"],
    进度说明: "进行中",
    一级标签: [],
    二级标签: [],
    "完成%": 20,
    反馈日期: "2026-11-12",
    计划完成日: "2026-11-20",
    ...over,
  };
}

describe("a-003 parseDaily", () => {
  it("用未完编号找到子事项，再取父大事项 record_id 作为 caseId；不报错", () => {
    const r = parseDaily(daily(), pending);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.recordId).toBe("recD1");
    expect(r.value.name).toBe("税务-核对底稿");
    expect(r.value.itemNumber).toBe("U-P-00001-002");
    expect(r.value.caseTitle).toBe("年度税务");
    expect(r.value.itemId).toBe("recI20");
    expect(r.value.caseId).toBe("recC9");
    expect(r.value.owners).toEqual(["负责人甲"]);
    expect(r.value.status).toBe("正常开展中");
    expect(r.value.statusRaw).toEqual(["正常开展中"]);
    expect(r.value.due).toBe("2026-11-20");
    expect(r.value.percent).toBe(20);
  });
  it("反查不到时 caseId、itemId 为 null，保留未完编号和大事项原文，不报错", () => {
    const r = parseDaily(daily({ 未完编号: "U-P-00999-001", 大事项: "尚未建档的大事项" }), pending);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.caseId).toBeNull();
    expect(r.value.itemId).toBeNull();
    expect(r.value.itemNumber).toBe("U-P-00999-001");
    expect(r.value.caseTitle).toBe("尚未建档的大事项");
  });
  it("当前状态：数组和字符串都能读，statusRaw 保持原样", () => {
    const a = parseDaily(daily({ 当前状态: ["延期"] }), pending);
    const s = parseDaily(daily({ 当前状态: "已完成" }), pending);
    expect(a.ok && a.value.status).toBe("延期");
    expect(a.ok && a.value.statusRaw).toEqual(["延期"]);
    expect(s.ok && s.value.status).toBe("已完成");
    expect(s.ok && s.value.statusRaw).toBe("已完成");
  });
  it("取值集合都认得", () => {
    for (const st of ["未启动", "紧急进行中", "正常开展中", "延期", "已完成", "取消"]) {
      const r = parseDaily(daily({ 当前状态: [st] }), pending);
      expect(r.ok && r.value.status).toBe(st);
    }
  });
});
