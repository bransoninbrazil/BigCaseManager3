// 验收 §5.2-1：同一份数据，未完列表的条数、分组、计数与 5.0.4 一致（golden 由 5.0.4 生成，见 tests/compat/v504/README.md）
import { describe, expect, it } from "vitest";
import golden from "../compat/v504/golden.json";
import type { FlowSpec } from "../../src/modules/store/contract";
import { boot } from "./helpers";
import { expectedUnderChainShort } from "../compat/v504/chain-short";

describe("A1 列表口径与 5.0.4 一致", () => {
  for (const golden0 of golden) {
    const spec = golden0.spec as FlowSpec;
    it(`${spec.who}/${spec.primary ?? "全部"}/${spec.priority ? "重点" : "-"}：行、分组、计数`, async () => {
      const { store } = await boot();
      const r = store.query(spec);
      // 按新链规则（A）：期望 = 5.0.4 golden + 链差异表（tests/compat/v504/chain-short.ts）
      const g = { ...golden0, ...expectedUnderChainShort(golden0) };
      expect(r.rows.map((x) => x.recordId).sort()).toEqual([...g.ids].sort());
      expect(r.counts.visible).toBe(g.count);
      expect(r.counts.status.open).toBe(g.count);
      expect(r.counts.who[spec.who]).toBe(g.count);
      const flat = r.groups.flatMap((grp) => grp.rows.map((row) => ({ recordId: row.recordId, primary: grp.primary, secondary: grp.secondary, caseId: grp.case?.caseId ?? null })));
      expect(flat.length).toBe(r.rows.length);
      const byId = new Map(flat.map((x) => [x.recordId, x]));
      for (const want of g.groups) expect(byId.get(want.recordId)).toEqual(want);
    });
  }
  it("机器人行不进列表，单独计 botsHidden；挂大事项的行跟大事项的一级/二级（规则 a）", async () => {
    const { store } = await boot();
    const r = store.query({ view: "flow", primary: null, priority: false, who: "all", status: "open" });
    expect(r.rows.some((x) => x.recordId === "recI8")).toBe(false);
    expect(r.counts.botsHidden).toBe(1);
    const i4 = r.rows.find((x) => x.recordId === "recI4");
    expect([i4?.primary, i4?.secondary]).toEqual(["工作", "重点"]);
  });
  it("反例：未知一级筛选返回空行且计数为 0，不抛错", async () => {
    const { store } = await boot();
    const r = store.query({ view: "flow", primary: "不存在的一级", priority: false, who: "all", status: "open" });
    expect([r.rows.length, r.counts.visible]).toEqual([0, 0]);
  });
  it("时间只返回 +08:00 ISO 原值（显示由界面经 timezone 换算）", async () => {
    const { store } = await boot();
    // 按新链规则（A）：recI1 与 recI2 同属 recC1|税务 链，「全部」档只出 recI2；改在「我的」档取 recI1（意图不变：时间原值）
    const i1 = store.query({ view: "flow", primary: null, priority: false, who: "mine", status: "open" }).rows.find((x) => x.recordId === "recI1");
    expect(i1?.due).toBe("2026-01-06T09:00:00.000+08:00");
  });
});
