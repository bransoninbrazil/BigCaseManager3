import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
import { createCatalogStore } from "./contract";
import { FILES } from "../repo/contract";
import { bcFiles, ROOT } from "../../../tests/fixtures/bc";
it("catalog-store 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });
it("read 前五个一级顺序与码正确", () => {
  const store = createCatalogStore(bcFiles()[`${ROOT}/${FILES.categories.relative}`] ?? null);
  const nodes = store.read().nodes;
  expect(nodes.slice(0, 5).map((n) => n.primary)).toEqual(["行程", "个人", "工作", "课程", "其他"]);
  expect(nodes.slice(0, 5).map((n) => n.code)).toEqual(["R", "P", "W", "C", "O"]);
  const work = nodes.find((n) => n.primary === "工作");
  expect(work?.secondaries).toContain("甲公司事项");
});
it("categories 缺失不抛且仍有五个一级", () => {
  const store = createCatalogStore(null);
  const nodes = store.read().nodes;
  expect(nodes.length).toBe(5);
  expect(nodes.every((n) => n.secondaries.length === 0)).toBe(true);
});
