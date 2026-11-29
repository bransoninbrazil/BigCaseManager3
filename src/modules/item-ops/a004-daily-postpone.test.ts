// a-004 daily.postpone：改计划完成日，不进回收站。人名只用负责人甲。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, hasKey, journalOf, okBatch, textOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const postpone = (recordId: string, due: string): Op =>
  ({ kind: "daily.postpone", expectRevision: 0, ref: { recordId }, due });

function withDaily(files: Record<string, string>): void {
  const key = Object.keys(files).find((k) => k.endsWith("下属日常工作清单-工程.json"));
  if (key === undefined) throw new Error("no daily table");
  const doc = JSON.parse(files[key]!) as { records: unknown[] };
  doc.records = [{
    record_id: "recD1", 小事项: "税务-核对底稿", 未完编号: "U-W-00001-002", 大事项: "年度税务",
    负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: "2026-01-08",
  }];
  files[key] = JSON.stringify(doc);
}

describe("a-004 daily.postpone", () => {
  it("把计划完成日改到 2026-01-12，不写 trash", async () => {
    const { snap } = await world(withDaily);
    const b = okBatch(plan(postpone("recD1", "2026-01-12"), snap));
    expect(hasKey(b, "trash")).toBe(false);
    const recs = textOf(b, "daily").records as { record_id: string; 计划完成日: string }[];
    expect(recs.find((x) => x.record_id === "recD1")?.["计划完成日"]).toBe("2026-01-12");
    expect(journalOf(b)).toMatchObject({ type: "update", record_id: "recD1", action: "postpone" });
    expect(extrasOf(plan(postpone("recD1", "2026-01-12"), snap)).previous).toMatchObject({ due: "2026-01-08" });
  });
  it("空日期 → due_required；同一天 → unchanged；没有这条 → not_found", async () => {
    const { snap } = await world(withDaily);
    expect(codeOf(plan(postpone("recD1", ""), snap))).toBe("due_required");
    expect(codeOf(plan(postpone("recD1", "2026-01-08"), snap))).toBe("unchanged");
    expect(codeOf(plan(postpone("recD9", "2026-01-12"), snap))).toBe("not_found");
  });
});
