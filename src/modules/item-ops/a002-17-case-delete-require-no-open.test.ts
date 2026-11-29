// a-002-17 case.delete 的 requireNoOpen（目录页删大事项）：open>0 → in_use；不带此参数时 0.0.1 行为不变。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, editRecords, fieldOf, okBatch, textOf, world } from "../../../tests/a002/helpers";
import { IDS, SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const del = (caseId: string, requireNoOpen?: true): Op => ({ kind: "case.delete", expectRevision: 0, ref: { caseId }, ...(requireNoOpen ? { requireNoOpen } : {}) });

describe("a-002-17 case.delete requireNoOpen", () => {
  it("C1 有未完成 + requireNoOpen → in_use（field c:recC1）", async () => {
    const { snap } = await world();
    const r = plan(del(IDS.C1, true), snap);
    expect([codeOf(r), fieldOf(r)]).toEqual(["in_use", "c:recC1"]);
  });
  it("不带 requireNoOpen：照 0.0.1 连子项进回收站", async () => {
    const { snap } = await world();
    expect(codeOf(plan(del(IDS.C1), snap))).toBe("ok");
  });
  it("子项全部已完成/取消 + requireNoOpen → 可删，进回收站", async () => {
    const { snap } = await world((f) => editRecords(f, SANDBOX, { recI9: { 状态: ["取消"] }, recI12: { 状态: ["完成"] } }));
    const b = okBatch(plan(del(IDS.C3, true), snap));
    expect(textOf(b, "trash").entries.at(-1)).toMatchObject({ kind: "case", caseId: IDS.C3 });
  });
});
