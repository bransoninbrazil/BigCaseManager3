import { describe, expect, it } from "vitest";
import type { PeoplePageResult, QueryResult, QuerySpec, Store } from "../../modules/store/contract";
import { unknownNameSet } from "./unknown-names";

function storeWith(people: Partial<PeoplePageResult> | (() => never)): Store {
  return {
    query: ((s: QuerySpec): QueryResult => {
      if (typeof people === "function") return people();
      if (s.view !== "people") throw new Error("unexpected");
      return { view: "people", missing: false, rows: [], groups: [], unrecognized: [], counts: { people: 0, groups: 0, awaiting: 0 }, revision: 1, ...people } as unknown as QueryResult;
    }) as Store["query"],
  } as unknown as Store;
}

const row = (name: string, aliases: string[], displayName = name) =>
  ({ id: `p-${name}`, name, aliases, displayName, hasFeishuId: false, bot: false, inactive: false, pending: false, awaitingFeishu: false, groups: [] }) as unknown as PeoplePageResult["rows"][number];

describe("unknownNameSet（A 答 11：trim 后按别名归一，unrecognized 存原样名）", () => {
  it("原样名带空格也能对上；比对前 trim", () => {
    const u = unknownNameSet(storeWith({ unrecognized: [{ name: " 旧写法丁 ", count: 2 }] }));
    expect(u.has("旧写法丁")).toBe(true);
    expect(u.has("  旧写法丁")).toBe(true);
    expect(u.has("负责人甲")).toBe(false);
  });
  it("能按名字 / 飞书名 / 别名对上的不算未识别", () => {
    const u = unknownNameSet(
      storeWith({ rows: [row("负责人甲", ["甲哥"], "负责人甲（飞书）")], unrecognized: [{ name: "甲哥", count: 1 }, { name: "负责人甲（飞书）", count: 1 }, { name: "旧写法丁", count: 1 }] }),
    );
    expect(u.has(" 甲哥 ")).toBe(false);
    expect(u.has("负责人甲（飞书）")).toBe(false);
    expect(u.has("旧写法丁")).toBe(true);
  });
  it("数据层出错或缺字段：一律不标未识别", () => {
    expect(unknownNameSet(storeWith(() => { throw new Error("people_missing"); })).has("旧写法丁")).toBe(false);
    expect(unknownNameSet(storeWith({ unrecognized: undefined as never, rows: undefined as never })).has("旧写法丁")).toBe(false);
  });
});
