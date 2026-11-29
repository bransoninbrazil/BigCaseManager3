// a-004 大事项也可走 item.postpone 改计划完成时间（任意日含过去）。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, okBatch, recOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const postpone = (recordId: string, due: string): Op =>
  ({ kind: "item.postpone", expectRevision: 0, ref: { recordId }, due });

describe("a-004 item.postpone 用于大事项", () => {
  it("给 recC1 写计划完成时间，状态不动", async () => {
    const { snap } = await world();
    const b = okBatch(plan(postpone("recC1", "2026-01-10T09:00:00.000+08:00"), snap));
    expect(recOf(b, "recC1")["计划完成时间"]).toBe("2026-01-10T09:00:00.000+08:00");
    expect(recOf(b, "recC1")["状态"]).toEqual(["进行中"]);
    expect(extrasOf(plan(postpone("recC1", "2026-01-10T09:00:00.000+08:00"), snap)).previous).toMatchObject({ due: null, caseId: "recC1" });
  });
  it("可改到过去；空日期 due_required；事项 recI2 原口径仍可用", async () => {
    const { snap } = await world();
    expect(recOf(okBatch(plan(postpone("recC1", "2025-12-20"), snap)), "recC1")["计划完成时间"]).toBe("2025-12-20");
    expect(codeOf(plan(postpone("recC1", ""), snap))).toBe("due_required");
    expect(recOf(okBatch(plan(postpone("recI2", "2026-01-10T09:00:00.000+08:00"), snap)), "recI2")["计划完成时间"]).toBe("2026-01-10T09:00:00.000+08:00");
  });
});
