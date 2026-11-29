// a-002-08 item.unarchive（撤销归档，界面撤销条用）：只认「归档」（旧状态≠已删除/归档），已删除的要走回收站恢复。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, editRecords, journalOf, okBatch, recOf, world } from "../../../tests/a002/helpers";
import { SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const unarchive = (recordId: string): Op => ({ kind: "item.unarchive", expectRevision: 0, ref: { recordId } });

describe("a-002-08 item.unarchive", () => {
  it("归档的事项 → archived=false，旧状态不变；日志 action unarchive", async () => {
    const { snap } = await world((f) => editRecords(f, SANDBOX, { recI1: { archived: true } }));
    const b = okBatch(plan(unarchive("recI1"), snap));
    expect(recOf(b, "recI1")).toMatchObject({ archived: false, 旧状态: "正常开展中" });
    expect(b.entries.map((e) => e.key)).toEqual(["pending"]);
    expect(journalOf(b)).toMatchObject({ type: "update", action: "unarchive" });
  });
  it("已删除（旧状态 已删除/归档）→ not_found（走 trash.restore）", async () => {
    const { snap } = await world();
    expect(codeOf(plan(unarchive("recI7"), snap))).toBe("not_found");
  });
  it("没归档 → unchanged；不存在 → not_found", async () => {
    const { snap } = await world();
    expect(codeOf(plan(unarchive("recI1"), snap))).toBe("unchanged");
    expect(codeOf(plan(unarchive("recNope"), snap))).toBe("not_found");
  });
});
