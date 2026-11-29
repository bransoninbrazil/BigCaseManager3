// a-002-15 catalog.abbr.rename：catalog.json 改名；未完成事项标题的简称部分同步改，已完成/取消保留原文字。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, journalOf, okBatch, recOf, textOf, world } from "../../../tests/a002/helpers";
import { IDS, SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const withCatalog = (f: Record<string, string>) => {
  f[`${SANDBOX}/catalog.json`] = JSON.stringify({ schema: "bigcase-catalog/v1", seq: 1, abbrs: [{ caseId: IDS.C1, name: "税务" }, { caseId: null, name: "家" }, { caseId: IDS.C2, name: "空" }], hiddenAbbrs: [] });
};
const rename = (caseId: string | null, from: string, to: string): Op => ({ kind: "catalog.abbr.rename", expectRevision: 0, caseId, from, to });

describe("a-002-15 catalog.abbr.rename", () => {
  it("挂大事项的简称：catalog 改名；C1 下未完成 I1/I2/I8 标题改；I5/I14 完成、I6 取消、I7 删除不动", async () => {
    const { snap } = await world(withCatalog);
    const r = plan(rename(IDS.C1, "税务", "报税务"), snap);
    const b = okBatch(r);
    expect(textOf(b, "catalog").abbrs).toEqual([{ caseId: IDS.C1, name: "报税务" }, { caseId: null, name: "家" }, { caseId: IDS.C2, name: "空" }]);
    expect(recOf(b, "recI1")["标题"]).toBe("报税务-整理票据");
    expect(recOf(b, "recI2")["标题"]).toBe("报税务-报税");
    expect(recOf(b, "recI8")["标题"]).toBe("报税务-机器人日报");
    for (const [id, t] of [["recI5", "税务-整理票据"], ["recI14", "税务-老记录"], ["recI6", "税务-已取消"], ["recI7", "税务-已删"]] as const) expect(recOf(b, id)["标题"]).toBe(t);
    expect([...(extrasOf(r)["affected"] as string[])].sort()).toEqual(["recI1", "recI2", "recI8"]);
    expect(journalOf(b)).toMatchObject({ type: "catalog", after: { kind: "abbr.rename", caseId: IDS.C1, from: "税务", to: "报税务" } });
  });
  it("共享简称（caseId=null）匹配所有大事项下同名简称：I9/I12 改，I13 完成不动", async () => {
    const { snap } = await world(withCatalog);
    const b = okBatch(plan(rename(null, "家", "家里"), snap));
    expect(recOf(b, "recI9")["标题"]).toBe("家里-打扫");
    expect(recOf(b, "recI12")["标题"]).toBe("家里-换季衣物");
    expect(recOf(b, "recI13")["标题"]).toBe("家-换季衣物");
  });
  it.each([
    ["新名含破折号 → validation_failed", rename(IDS.C1, "税务", "报-税"), "validation_failed"],
    ["同名 → unchanged", rename(IDS.C2, "空", "空"), "unchanged"],
    ["catalog 里没有这个简称 → not_found", rename(IDS.C1, "不存在", "新名"), "not_found"],
  ])("反例：%s", async (_n, op, code) => {
    const { snap } = await world(withCatalog);
    expect(codeOf(plan(op, snap))).toBe(code);
  });
  it("同大事项下改成已有名 → name_taken", async () => {
    const { snap } = await world((f) => { withCatalog(f); const p = `${SANDBOX}/catalog.json`; const d = JSON.parse(f[p]!); d.abbrs.push({ caseId: IDS.C1, name: "账本" }); f[p] = JSON.stringify(d); });
    expect(codeOf(plan(rename(IDS.C1, "税务", "账本"), snap))).toBe("name_taken");
  });
});
