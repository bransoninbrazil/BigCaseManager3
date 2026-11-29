// a-002-14 catalog.secondary.delete：未完成数=0 才能删（按条、按生效标签）；已完成原文字不动。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, fieldOf, hasKey, journalOf, okBatch, textOf, world } from "../../../tests/a002/helpers";
import { SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const del = (primary: string, name: string): Op => ({ kind: "catalog.secondary.delete", expectRevision: 0, primary, name });
const addSecondary = (name: string) => (f: Record<string, string>) => {
  const p = `${SANDBOX}/categories.json`;
  const doc = JSON.parse(f[p]!) as { primaries: Record<string, string[]> };
  doc.primaries["工作"]!.push(name);
  f[p] = JSON.stringify(doc);
};

describe("a-002-14 catalog.secondary.delete", () => {
  it.each([
    ["工作/乙公司 有未完成（I3、I11）", del("工作", "乙公司"), "s:工作/乙公司"],
    ["工作/重点 有未完成（I4 跟大事项走）", del("工作", "重点"), "s:工作/重点"],
    ["个人/家务 有未完成（I9、I12）", del("个人", "家务"), "s:个人/家务"],
  ])("%s → in_use（field 节点 id）", async (_n, op, field) => {
    const { snap } = await world();
    const r = plan(op, snap);
    expect([codeOf(r), fieldOf(r)]).toEqual(["in_use", field]);
  });
  it("没有记录的二级 → 删掉，只写 categories", async () => {
    const { snap } = await world(addSecondary("空二级"));
    const b = okBatch(plan(del("工作", "空二级"), snap));
    expect(textOf(b, "categories").primaries["工作"]).toEqual(["甲公司事项", "重点", "乙公司"]);
    expect(hasKey(b, "pending")).toBe(false);
    expect(journalOf(b)).toMatchObject({ type: "catalog", after: { kind: "secondary.delete", primary: "工作", name: "空二级" } });
  });
  it("自身标签是家务但跟大事项走到 重点 的 I4 不算家务的未完成", async () => {
    const { snap } = await world((f) => {
      const p = `${SANDBOX}/tables/GBOT多维表格-未完事项管理清单.json`;
      const doc = JSON.parse(f[p]!) as { records: Record<string, unknown>[] };
      for (const r of doc.records) if (r["record_id"] === "recI9" || r["record_id"] === "recI12") r["状态"] = ["完成"];
      f[p] = JSON.stringify(doc);
    });
    expect(codeOf(plan(del("个人", "家务"), snap))).toBe("ok");
  });
  it("不存在 → not_found", async () => {
    const { snap } = await world();
    expect(codeOf(plan(del("工作", "不存在"), snap))).toBe("not_found");
  });
  it("未分二级不是目录里的二级 → not_found，不改 categories", async () => {
    const { snap } = await world();
    expect(codeOf(plan(del("工作", "未分二级"), snap))).toBe("not_found");
  });
});
