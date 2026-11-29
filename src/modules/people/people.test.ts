import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
import { createPeople } from "./contract";
import { FILES } from "../repo/contract";
import { bcFiles, ROOT } from "../../../tests/fixtures/bc";
it("people 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });
it("读 people.json 机器人甲为 bot 且 normalize 别名", () => {
  const p = createPeople(bcFiles()[`${ROOT}/${FILES.people.relative}`] ?? null);
  const bot = p.read().find((x) => x.name === "机器人甲");
  expect(bot?.bot).toBe(true);
  expect(p.normalize("甲简称")).toBe("成员甲");
});
it("people 缺失不抛且 normalize 返回 null", () => {
  const p = createPeople(null);
  expect(p.read()).toEqual([]);
  expect(p.normalize("成员甲")).toBeNull();
});
