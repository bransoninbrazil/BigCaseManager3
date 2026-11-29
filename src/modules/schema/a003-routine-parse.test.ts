// a-003 schema 例行解析。夹具来自 samples-003/ANSWERS.md 脱敏示例（负责人甲/乙…），不用原 JSON 真名。
import { describe, expect, it } from "vitest";
import { parseRoutine } from "./contract";

const SUN = {
  text: "周日 18:00：问负责人要本周周目标",
  kind: "weekly_6",
  time: "18:00",
  v: 330,
  id: "recR1#0",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [7] },
  start: "2026-11-12",
  action: "问负责人要本周周目标",
  owners: ["负责人甲"],
  helpers: [],
  person_ids: { owners: ["p_001"], helpers: [] },
  tz: "America/Sao_Paulo",
};

const WORK = {
  text: "工作日 18:00：提示填表人填日报",
  kind: "workdays",
  time: "18:00",
  v: 330,
  id: "recR1#2",
  cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] },
  start: "2026-11-12",
  action: "提示填表人填日报",
  owners: ["负责人乙", "负责人丙", "负责人丁"],
  helpers: [],
  person_ids: { owners: ["p_002", "p_004", "p_003"], helpers: [] },
  tz: "America/Sao_Paulo",
};

function group(acts: unknown) {
  return {
    record_id: "recR1",
    事项: "每日收尾清单",
    事项说明: "只是说明，不要当规则解析",
    一级标签: ["工作"],
    二级标签: ["甲公司事项"],
    负责人: ["负责人甲"],
    协助人: [],
    状态: [],
    例行规则: acts,
  };
}

describe("a-003 parseRoutine", () => {
  it("例行规则本身就是动作数组（没有 acts 键）；周日动作 weekdays:[7] → weekly ISO 7，不是周六", () => {
    const r = parseRoutine(group([SUN, WORK]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.recordId).toBe("recR1");
    expect(r.value.name).toBe("每日收尾清单");
    expect(r.value.primary).toBe("工作");
    expect(r.value.secondary).toBe("甲公司事项");
    expect(r.value.acts).toHaveLength(2);
    const sun = r.value.acts[0]!;
    expect(sun.id).toBe("recR1#0");
    expect(sun.time).toBe("18:00");
    expect(sun.startDay).toBe("2026-11-12");
    expect(sun.action).toBe("问负责人要本周周目标");
    expect(sun.owners).toEqual(["负责人甲"]);
    expect(sun.ownerIds).toEqual(["p_001"]);
    expect(sun.tz).toBe("America/Sao_Paulo");
    expect(sun.kind).toBe("weekly_6");
    expect(sun.rule).toEqual({ kind: "weekly", weekdays: [7] });
    const work = r.value.acts[1]!;
    expect(work.rule).toEqual({ kind: "weekdays" });
    expect(work.owners).toEqual(["负责人乙", "负责人丙", "负责人丁"]);
  });
  it("不要把外包一层 {acts:[...]} 当成现行格式：没有「例行规则」数组则 parse_failed", () => {
    const r = parseRoutine({ record_id: "recR1", 事项: "每日收尾清单", acts: [SUN] });
    expect(r).toEqual({ ok: false, code: "parse_failed", path: "例行规则" });
  });
  it("没有 cycle 数组时，旧 kind weekly_6 兜底为 ISO 7（周日），weekly_0 兜底为 ISO 1", () => {
    const onlyKind = { ...SUN, cycle: undefined, kind: "weekly_6" };
    const monday = { ...SUN, id: "recR1#1", kind: "weekly_0", cycle: undefined, text: "周一 08:00：例", action: "例", time: "08:00" };
    const r = parseRoutine(group([onlyKind, monday]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.acts[0]!.rule).toEqual({ kind: "weekly", weekdays: [7] });
    expect(r.value.acts[1]!.rule).toEqual({ kind: "weekly", weekdays: [1] });
  });
  it("有 cycle.weekdays 时以数组为准，即使 kind 写错成 weekly_6", () => {
    const mismatched = { ...SUN, kind: "weekly_6", cycle: { kind: "every", every: 1, unit: "week", weekdays: [1] } };
    const r = parseRoutine(group([mismatched]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.acts[0]!.rule).toEqual({ kind: "weekly", weekdays: [1] });
  });
  it("无 cycle 的 weekly_2nd_workday 按每周二展开；真正认不出的 kind 跳过，整组仍成功", () => {
    const ghost = { text: "每周第二个工作日 09:00：评价", kind: "weekly_2nd_workday", time: "09:00", id: "recR1#9", start: "2026-01-01", action: "评价", owners: [], helpers: [] };
    const unknown = { text: "无法识别", kind: "not_a_real_kind", time: "09:00", id: "recR1#8" };
    const r = parseRoutine(group([SUN, ghost, unknown]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.acts.map((a) => a.id)).toEqual(["recR1#0", "recR1#9"]);
    expect(r.value.acts[1]!.rule).toEqual({ kind: "weekly", weekdays: [2] });
  });
});
