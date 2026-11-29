// 0.0.1 追加：颜色键出现在 query 的行、分组、选项里，同一规则；读取不写文件
import { describe, expect, it } from "vitest";
import { hashTree } from "../../src/modules/safe-write/testing";
import { ROOT } from "../fixtures/bc";
import { boot } from "./helpers";
describe("A5 颜色键", () => {
  it("options.primaryColors 覆盖 categories 全部一级；行和分组的颜色键与之一致；重点 为 sl", async () => {
    const { store, files } = await boot();
    const before = await hashTree(files, ROOT);
    const r = store.query({ view: "flow", primary: null, priority: false, who: "all", status: "open" });
    expect(r.options.primaryColors).toEqual({ 行程: "trip", 个人: "personal", 工作: "work", 课程: "course", 其他: "misc" });
    expect(r.options.priorityColorKey).toBe("priority");
    expect(r.rows.find((x) => x.recordId === "recI4")?.colorKey).toBe("priority");
    expect(r.rows.find((x) => x.recordId === "recI9")?.colorKey).toBe("personal");
    for (const g of r.groups) for (const row of g.rows) expect(row.colorKey).toBe(g.colorKey);
    expect(await hashTree(files, ROOT)).toEqual(before);
  });
});
