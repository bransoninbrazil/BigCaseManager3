// a-003 item.reschedule：设备时区目标日，保留原时刻，无时刻则写 YYYY-MM-DD；拒拖进已逾期。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, journalOf, okBatch, recOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const rs = (recordId: string, to: "today" | "tomorrow" | "dayAfter"): Op =>
  ({ kind: "item.reschedule", expectRevision: 0, ref: { recordId }, to });

describe("a-003 item.reschedule", () => {
  it("recI2 逾期 原时刻圣保罗 22:00：拖到今天 → 2026-01-06T09:00:00.000+08:00；previous.due 为原值", async () => {
    const { snap } = await world();
    const b = okBatch(plan(rs("recI2", "today"), snap));
    expect(recOf(b, "recI2")["计划完成时间"]).toBe("2026-01-06T09:00:00.000+08:00");
    expect(extrasOf(plan(rs("recI2", "today"), snap)).previous).toMatchObject({ due: "2026-01-04T09:00:00.000+08:00" });
    expect(journalOf(b)).toMatchObject({ type: "update", record_id: "recI2", action: "reschedule" });
  });
  it("recI2 拖到明天 / 后天", async () => {
    const { snap } = await world();
    expect(recOf(okBatch(plan(rs("recI2", "tomorrow"), snap)), "recI2")["计划完成时间"]).toBe("2026-01-07T09:00:00.000+08:00");
    expect(recOf(okBatch(plan(rs("recI2", "dayAfter"), snap)), "recI2")["计划完成时间"]).toBe("2026-01-08T09:00:00.000+08:00");
  });
  it("没有原时刻（recI9 due 为空）拖到今天 → 只写设备日 2026-01-05，不带时刻", async () => {
    const { snap } = await world();
    expect(recOf(okBatch(plan(rs("recI9", "today"), snap)), "recI9")["计划完成时间"]).toBe("2026-01-05");
  });
  it("to 为 overdue → overdue_drop", async () => {
    const { snap } = await world();
    const op = { kind: "item.reschedule", expectRevision: 0, ref: { recordId: "recI2" }, to: "overdue" } as unknown as Op;
    expect(codeOf(plan(op, snap))).toBe("overdue_drop");
  });
});
