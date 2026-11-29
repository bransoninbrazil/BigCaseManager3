// a-005 例行规则写成 5.0.4 数组（v:330，无 acts 键）。
import { describe, expect, it } from "vitest";
import { serializeRoutineActs } from "./contract";
import type { RoutineAct } from "./contract";

const act = (o: Partial<RoutineAct> & Pick<RoutineAct, "id" | "rule" | "action">): RoutineAct => ({
  text: "", kind: "", time: null, startDay: "2026-01-01",
  owners: ["负责人甲"], helpers: [], ownerIds: [], helperIds: [], tz: "America/Sao_Paulo",
  ...o,
});

describe("a-005 serializeRoutineActs", () => {
  it("周日动作写成 weekly_6 + every weekdays[7]，跟随系统写 system，不包 acts 键", () => {
    const rows = serializeRoutineActs([
      act({ id: "recR2#0", rule: { kind: "weekly", weekdays: [7] }, time: "18:00", action: "问负责人要本周周目标", tz: "system" }),
    ], "recR2");
    expect(Array.isArray(rows)).toBe(true);
    expect(rows[0]).toMatchObject({
      v: 330, id: "recR2#0", kind: "weekly_6",
      cycle: { kind: "every", every: 1, unit: "week", weekdays: [7] },
      time: "18:00", action: "问负责人要本周周目标", tz: "system",
    });
    expect(rows[0]?.text).toBe("每周日 18:00：问负责人要本周周目标");
    expect(rows).not.toHaveProperty("acts");
  });
});
