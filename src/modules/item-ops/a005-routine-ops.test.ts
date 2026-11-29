// a-005 例行组/动作的新建、改、删、排序；组级负责人写空数组；动作 id 取最大序号+1。
import { describe, expect, it } from "vitest";
import type { Op, RoutineActInput } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, fieldOf, hasKey, okBatch, textOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);

const actIn = (over: Partial<RoutineActInput> = {}): RoutineActInput => ({
  rule: { kind: "weekdays" },
  time: "18:00",
  startDay: "2026-01-01",
  action: "提示填表人填日报",
  owners: ["负责人甲"],
  helpers: [],
  tz: "巴西",
  ...over,
});

function withRoutine(files: Record<string, string>, records: unknown[], order?: string[]): void {
  const key = Object.keys(files).find((k) => k.endsWith("例行管理事项.json"));
  if (key === undefined) throw new Error("no routine table");
  const doc = JSON.parse(files[key]!) as { records: unknown[] };
  doc.records = records;
  files[key] = JSON.stringify(doc);
  if (order !== undefined) {
    const home = key.replace(/\/tables\/.*$/, "");
    files[`${home}/routine-order.json`] = JSON.stringify({ schema: "bigcase-routine-order/v1", seq: 1, ids: order });
  }
}

const recR1 = {
  record_id: "recR1", 事项: "每日收尾清单", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  负责人: [], 协助人: [], 状态: [],
  例行规则: [
    {
      v: 330, id: "recR1#0", kind: "weekly_6", cycle: { kind: "every", every: 1, unit: "week", weekdays: [7] },
      text: "每周日 18:00：问负责人要本周周目标", time: "18:00", start: "2026-01-01",
      action: "问负责人要本周周目标", owners: ["负责人甲"], helpers: [], tz: "America/Sao_Paulo",
    },
    {
      v: 330, id: "recR1#2", kind: "workdays", cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] },
      text: "工作日 18:00：提示填表人填日报", time: "18:00", start: "2026-01-01",
      action: "提示填表人填日报", owners: ["负责人乙"], helpers: [], tz: "America/Sao_Paulo",
    },
  ],
};

describe("a-005 routine 组与动作 op", () => {
  it("新建空组：组级负责人/协助人为空数组，可写入 routine-order", async () => {
    const { snap } = await world();
    const b = okBatch(plan({ kind: "routine.create", expectRevision: 0, input: { name: "月结清单", primary: "工作", secondary: "甲公司事项" } }, snap));
    expect(hasKey(b, "routine")).toBe(true);
    expect(hasKey(b, "routineOrder")).toBe(true);
    const recs = textOf(b, "routine").records as Record<string, unknown>[];
    const created = recs.find((r) => r["事项"] === "月结清单")!;
    expect(created["负责人"]).toEqual([]);
    expect(created["协助人"]).toEqual([]);
    expect(created["例行规则"]).toEqual([]);
  });
  it("新建动作 id 取未占用的下一序号（#0 与 #2 已在则写 #3），跟随系统落盘 system", async () => {
    const { snap } = await world((f) => withRoutine(f, [recR1]));
    const b = okBatch(plan({
      kind: "routine.actCreate", expectRevision: 0,
      ref: { recordId: "recR1" },
      input: actIn({ tz: "跟随系统", action: "只做一次", rule: { kind: "once" }, time: null, startDay: "2026-02-01" }),
    }, snap));
    const recs = textOf(b, "routine").records as { record_id: string; 例行规则: { id: string; tz: string; kind: string; cycle: unknown }[] }[];
    const acts = recs.find((r) => r.record_id === "recR1")!["例行规则"];
    expect(acts.map((a) => a.id)).toEqual(["recR1#0", "recR1#2", "recR1#3"]);
    expect(acts[2]).toMatchObject({ v: 330, kind: "once", cycle: { kind: "once" }, tz: "system" });
  });
  it("删最后一个动作留下空组；删组进回收站 kind routine，extras.trashId", async () => {
    const onlyOne = {
      ...recR1,
      例行规则: [recR1.例行规则[0]],
    };
    const { snap } = await world((f) => withRoutine(f, [onlyOne]));
    const afterDel = okBatch(plan({ kind: "routine.actDelete", expectRevision: 0, ref: { recordId: "recR1", actId: "recR1#0" } }, snap));
    const recs = textOf(afterDel, "routine").records as { record_id: string; 例行规则: unknown[] }[];
    expect(recs.find((r) => r.record_id === "recR1")?.["例行规则"]).toEqual([]);
    expect(textOf(afterDel, "trash").entries.some((e: { kind: string }) => e.kind === "routine-act")).toBe(true);
    expect(extrasOf(plan({ kind: "routine.actDelete", expectRevision: 0, ref: { recordId: "recR1", actId: "recR1#0" } }, snap)).trashId).toBeTruthy();

    const { snap: snap2 } = await world((f) => withRoutine(f, [recR1], ["recR1"]));
    const delG = okBatch(plan({ kind: "routine.delete", expectRevision: 0, ref: { recordId: "recR1" } }, snap2));
    const left = (textOf(delG, "routine").records as { record_id: string }[]).map((r) => r.record_id);
    expect(left).not.toContain("recR1");
    expect(textOf(delG, "trash").entries.some((e: { kind: string }) => e.kind === "routine")).toBe(true);
  });
  it("找不到 → not_found；一级不合法 → invalid_primary；开始日空 → validation_failed", async () => {
    const { snap } = await world((f) => withRoutine(f, [recR1]));
    expect(codeOf(plan({ kind: "routine.update", expectRevision: 0, ref: { recordId: "recR9" }, patch: { name: "无" } }, snap))).toBe("not_found");
    expect(codeOf(plan({ kind: "routine.update", expectRevision: 0, ref: { recordId: "recR1" }, patch: { primary: "不存在的一级" } }, snap))).toBe("invalid_primary");
    expect(codeOf(plan({
      kind: "routine.actCreate", expectRevision: 0, ref: { recordId: "recR1" },
      input: actIn({ startDay: "" }),
    }, snap))).toBe("validation_failed");
    expect(fieldOf(plan({
      kind: "routine.actCreate", expectRevision: 0, ref: { recordId: "recR1" },
      input: actIn({ startDay: "" }),
    }, snap))).toBe("startDay");
  });
});
