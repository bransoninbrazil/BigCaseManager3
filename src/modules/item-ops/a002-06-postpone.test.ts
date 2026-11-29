// a-002-06 item.postpone（延期）：只改计划完成时间，状态不动（A 默认 1）。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, journalOf, okBatch, recOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const postpone = (recordId: string, due: string): Op => ({ kind: "item.postpone", expectRevision: 0, ref: { recordId }, due });

describe("a-002-06 item.postpone", () => {
  it("改计划完成时间；状态、旧状态不动；只写表；日志 update + action postpone", async () => {
    const { snap } = await world();
    const b = okBatch(plan(postpone("recI2", "2026-01-10T09:00:00.000+08:00"), snap));
    expect(recOf(b, "recI2")).toMatchObject({ 计划完成时间: "2026-01-10T09:00:00.000+08:00", 状态: ["延期"], 旧状态: "延期未开始" });
    expect(b.entries.map((e) => e.key)).toEqual(["pending"]);
    expect(journalOf(b)).toMatchObject({ type: "update", record_id: "recI2", action: "postpone", before: { 计划完成时间: "2026-01-04T09:00:00.000+08:00" } });
  });
  it("进行中的事项延期后仍是进行中", async () => {
    const { snap } = await world();
    expect(recOf(okBatch(plan(postpone("recI1", "2026-01-13"), snap)), "recI1")).toMatchObject({ 状态: ["进行中"], 计划完成时间: "2026-01-13" });
  });
  it.each([
    ["空日期 → due_required", postpone("recI2", ""), "due_required"],
    ["同一日期 → unchanged", postpone("recI2", "2026-01-04T09:00:00.000+08:00"), "unchanged"],
    ["已删除 → not_found", postpone("recI7", "2026-01-10"), "not_found"],
  ])("反例：%s", async (_n, op, code) => {
    const { snap } = await world();
    expect(codeOf(plan(op, snap))).toBe(code);
  });
});
