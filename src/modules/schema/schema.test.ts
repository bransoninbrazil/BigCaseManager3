import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
import { parseTable, parseItem } from "./contract";
import { FILES } from "../repo/contract";
import { bcFiles, ROOT } from "../../../tests/fixtures/bc";
it("schema 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });
it("parseTable 解析主表并含 recC1/recI1", () => {
  const r = parseTable(bcFiles()[`${ROOT}/${FILES.pending.relative}`] ?? "", `${ROOT}/${FILES.pending.relative}`);
  expect(r.ok).toBe(true);
  if (r.ok) {
    const ids = r.value.records.map((x) => x.record_id);
    expect(ids).toContain("recC1");
    expect(ids).toContain("recI1");
  }
});
it("parseItem 大事项为 Case", () => {
  const r = parseItem({ record_id: "recC1", 层级: ["大事项"], 标题: "年度税务", 一级标签: ["工作"], 二级标签: ["甲公司事项"] });
  expect(r.ok).toBe(true);
  if (r.ok) { expect("kind" in r.value).toBe(false); expect(r.value.caseId).toBe("recC1"); expect(r.value.name).toBe("年度税务"); }
});
it("parseItem 临时追加且未开始", () => {
  const r = parseItem({ record_id: "recI3", 层级: ["事项"], 标题: "成员丙", 任务属性: ["临时追加事项"], 父事项: [], 状态: ["未开始"], 旧状态: "未启动" });
  expect(r.ok).toBe(true);
  if (r.ok && "kind" in r.value) {
    expect(r.value.kind).toBe("临时追加");
    expect(r.value.status).toBe("未开始");
  }
});
it("parseItem 已删除归档 archived", () => {
  const r = parseItem({ record_id: "recI7", 层级: ["事项"], 标题: "成员乙", archived: true, 旧状态: "已删除/归档", 状态: ["取消"] });
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.value.archived).toBe(true);
});
it("parseItem 菜单归档只认 archived:true，不依赖旧状态", () => {
  const r = parseItem({ record_id: "recA1", 层级: ["事项"], 标题: "事项甲", archived: true, 状态: ["进行中"] });
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.value.archived).toBe(true);
});
it("parseItem 旧状态「归档」或「已删除」也视为归档（23.1-18）", () => {
  const a = parseItem({ record_id: "recA2", 层级: ["事项"], 标题: "事项甲", 旧状态: "归档", 状态: ["进行中"] });
  const b = parseItem({ record_id: "recA3", 层级: ["事项"], 标题: "事项乙", 旧状态: "已删除", 状态: ["取消"] });
  expect(a.ok && a.value.archived).toBe(true);
  expect(b.ok && b.value.archived).toBe(true);
});

it("parseTable 坏 JSON 失败", () => {
  const r = parseTable("{not json", "table.json");
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.code).toBe("parse_failed");
});
// 审合时改（A）：与 5.0.4 mapStatus 对齐（trim、紧急进行中 → urgent）
it("parseItem 状态 trim，紧急进行中给 urgent", () => {
  const r = parseItem({ record_id: "recI99", 层级: ["事项"], 标题: "周九", 状态: [" 紧急进行中 "] });
  expect(r.ok).toBe(true);
  if (r.ok && "kind" in r.value) { expect(r.value.status).toBe("进行中"); expect(r.value.urgent).toBe(true); }
});

it("大事项解析带负责人（审合时改（A））", () => {
  const r = parseItem({ record_id: "recC_owner", 层级: ["大事项"], 标题: "示例大事项", 负责人: ["成员甲"] });
  expect(r.ok && "caseId" in r.value ? r.value.owners : null).toEqual(["成员甲"]);
});
