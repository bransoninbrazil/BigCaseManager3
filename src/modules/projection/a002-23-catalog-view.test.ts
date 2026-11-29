// a-002-23 query {view:"catalog"}：PRD 3.4 目录页——一级只读、二级、大事项、简称；每项 open/done/cancelled 按条计（跟大事项走），不含归档。
import { describe, expect, it } from "vitest";
import type { CatalogEntry, CatalogResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { IDS, ROOT } from "../../../tests/fixtures/bc";

const withCatalog = (f: Record<string, string>) => {
  f[`${ROOT}/catalog.json`] = JSON.stringify({ schema: "bigcase-catalog/v1", seq: 1, abbrs: [{ caseId: IDS.C1, name: "税务" }, { caseId: null, name: "家" }], hiddenAbbrs: [] });
  const p = `${ROOT}/categories.json`;
  const doc = JSON.parse(f[p]!) as { primaries: Record<string, string[]> };
  doc.primaries["课程"] = ["空课"];
  f[p] = JSON.stringify(doc);
};
const cat = () => query(projSnap(withCatalog), { view: "catalog" }) as CatalogResult;
const node = (r: CatalogResult, id: string): CatalogEntry => { const n = r.rows.find((x) => x.id === id); if (!n) throw new Error(`没有节点 ${id}`); return n; };

describe("a-002-23 catalog view", () => {
  it("五个一级：level 0、只读、不可删、带编号前缀，顺序同目录", () => {
    const r = cat();
    expect(r.view).toBe("catalog");
    const ps = r.rows.filter((x) => x.kind === "primary");
    expect(ps.map((x) => [x.id, x.code])).toEqual([["p:行程", "R"], ["p:个人", "P"], ["p:工作", "W"], ["p:课程", "C"], ["p:其他", "O"]]);
    for (const p of ps) expect(p).toMatchObject({ level: 0, parentId: null, writable: false, deletable: false });
  });
  it("二级计数按条、跟大事项走、不含已删除", () => {
    const r = cat();
    expect(node(r, "s:工作/甲公司事项")).toMatchObject({ parentId: "p:工作", level: 1, kind: "secondary", counts: { open: 3, done: 2, cancelled: 1 }, writable: true, deletable: false });
    expect(node(r, "s:工作/重点").counts).toEqual({ open: 1, done: 1, cancelled: 0 });
    expect(node(r, "s:工作/乙公司").counts).toEqual({ open: 2, done: 0, cancelled: 0 });
    expect(node(r, "s:个人/家务").counts).toEqual({ open: 2, done: 1, cancelled: 0 });
  });
  it("没有记录的二级 → 全 0、可删", () => {
    expect(node(cat(), "s:课程/空课")).toMatchObject({ counts: { open: 0, done: 0, cancelled: 0 }, deletable: true });
  });
  it("一级计数 = 其下各二级之和；大事项本身不计", () => {
    const r = cat();
    expect(node(r, "p:工作").counts).toEqual({ open: 6, done: 3, cancelled: 1 });
    expect(node(r, "p:个人").counts).toEqual({ open: 2, done: 1, cancelled: 0 });
    expect(node(r, "p:行程").counts).toEqual({ open: 0, done: 0, cancelled: 0 });
  });
  it("大事项节点：挂在其二级下，level 2，名字=大事项标题", () => {
    const r = cat();
    expect(node(r, `c:${IDS.C1}`)).toMatchObject({ name: "年度税务", parentId: "s:工作/甲公司事项", level: 2, kind: "case", counts: { open: 3, done: 2, cancelled: 1 }, deletable: false });
    expect(node(r, `c:${IDS.C3}`).counts).toEqual({ open: 2, done: 1, cancelled: 0 });
  });
  it("简称：挂大事项的在大事项下；共享简称 parentId null；计数按条", () => {
    const r = cat();
    expect(node(r, "a:recC1/税务")).toMatchObject({ name: "税务", parentId: `c:${IDS.C1}`, level: 3, kind: "abbr", counts: { open: 3, done: 2, cancelled: 1 } });
    expect(node(r, "a:*/家")).toMatchObject({ parentId: null, level: 3, counts: { open: 2, done: 1, cancelled: 0 } });
  });
});
