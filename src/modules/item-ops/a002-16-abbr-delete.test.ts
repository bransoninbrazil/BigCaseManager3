// a-002-16 catalog.abbr.delete：未完成数=0 才能删；从 abbrs 去掉并放进 hiddenAbbrs（A 默认 11）。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, fieldOf, hasKey, okBatch, textOf, world } from "../../../tests/a002/helpers";
import { IDS, SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const withCatalog = (f: Record<string, string>) => {
  f[`${SANDBOX}/catalog.json`] = JSON.stringify({ schema: "bigcase-catalog/v1", seq: 1, abbrs: [{ caseId: IDS.C1, name: "税务" }, { caseId: null, name: "家" }, { caseId: IDS.C2, name: "空" }], hiddenAbbrs: [] });
};
const del = (caseId: string | null, name: string): Op => ({ kind: "catalog.abbr.delete", expectRevision: 0, caseId, name });

describe("a-002-16 catalog.abbr.delete", () => {
  it("C1/税务 有未完成 → in_use（field a:recC1/税务）", async () => {
    const { snap } = await world(withCatalog);
    const r = plan(del(IDS.C1, "税务"), snap);
    expect([codeOf(r), fieldOf(r)]).toEqual(["in_use", "a:recC1/税务"]);
  });
  it("共享简称 家 有未完成 → in_use（field a:*/家）", async () => {
    const { snap } = await world(withCatalog);
    expect(fieldOf(plan(del(null, "家"), snap))).toBe("a:*/家");
  });
  it("没有未完成：从 abbrs 去掉、进 hiddenAbbrs；只写 catalog", async () => {
    const { snap } = await world(withCatalog);
    const b = okBatch(plan(del(IDS.C2, "空"), snap));
    const doc = textOf(b, "catalog");
    expect(doc.abbrs).toEqual([{ caseId: IDS.C1, name: "税务" }, { caseId: null, name: "家" }]);
    expect(doc.hiddenAbbrs).toEqual([{ caseId: IDS.C2, name: "空" }]);
    expect(hasKey(b, "pending")).toBe(false);
  });
  it("不存在 → not_found", async () => {
    const { snap } = await world(withCatalog);
    expect(codeOf(plan(del(IDS.C2, "不存在"), snap))).toBe("not_found");
  });
});
