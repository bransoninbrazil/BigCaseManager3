// a-002-07 item.archive（归档）：archived 勾选，不进回收站，旧状态不改（A 默认 2；features 13.8）。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, journalOf, okBatch, recOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const archive = (recordId: string): Op => ({ kind: "item.archive", expectRevision: 0, ref: { recordId } });

describe("a-002-07 item.archive", () => {
  it("archived=true，旧状态/状态不变，不写 trash.json；日志 update + action archive", async () => {
    const { snap } = await world();
    const b = okBatch(plan(archive("recI1"), snap));
    expect(recOf(b, "recI1")).toMatchObject({ archived: true, 旧状态: "正常开展中", 状态: ["进行中"] });
    expect(b.entries.map((e) => e.key)).toEqual(["pending"]);
    expect(journalOf(b)).toMatchObject({ type: "update", record_id: "recI1", action: "archive", before: { archived: false }, after: { archived: true } });
  });
  it("已完成的事项也能归档", async () => {
    const { snap } = await world();
    expect(recOf(okBatch(plan(archive("recI5"), snap)), "recI5")).toMatchObject({ archived: true, 旧状态: "完结" });
  });
  it("已删除/已归档 → not_found；大事项 id → not_found", async () => {
    const { snap } = await world();
    expect(codeOf(plan(archive("recI7"), snap))).toBe("not_found");
    expect(codeOf(plan(archive("recC1"), snap))).toBe("not_found");
  });
});
