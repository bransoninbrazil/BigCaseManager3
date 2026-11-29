// 0.0.6 补：query({view:"options", caseId}) 按大事项收窄简称。
import { describe, expect, it } from "vitest";
import type { OptionsResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { IDS, ROOT } from "../../../tests/fixtures/bc";

const withCatalog = (f: Record<string, string>) => {
  f[`${ROOT}/catalog.json`] = JSON.stringify({ schema: "bigcase-catalog/v1", seq: 1, abbrs: [{ caseId: IDS.C1, name: "税务" }, { caseId: null, name: "家" }, { caseId: IDS.C2, name: "空" }], hiddenAbbrs: [] });
};
const opt = (spec: Record<string, unknown>) => (query(projSnap(withCatalog), { view: "options", ...spec } as never) as OptionsResult).options.abbrs;

describe("a-006 options caseId 收窄简称", () => {
  it("不给 caseId：全量", () => { expect(opt({})).toEqual(["税务", "家", "空"]); });
  it("给 caseId：该大事项 + 共享", () => { expect(opt({ caseId: IDS.C1 })).toEqual(["税务", "家"]); });
  it("caseId=null：只共享", () => { expect(opt({ caseId: null })).toEqual(["家"]); });
});
