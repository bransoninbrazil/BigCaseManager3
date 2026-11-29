// a-005 item.postpone / daily.postpone 接受 due:null，清掉计划完成日；已是 null 则 unchanged；空串仍 due_required。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, fieldOf, okBatch, recOf, textOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const itemPostpone = (recordId: string, due: string | null): Op =>
  ({ kind: "item.postpone", expectRevision: 0, ref: { recordId }, due });
const dailyPostpone = (recordId: string, due: string | null): Op =>
  ({ kind: "daily.postpone", expectRevision: 0, ref: { recordId }, due });

function withDaily(files: Record<string, string>, over: Record<string, unknown> = {}): void {
  const key = Object.keys(files).find((k) => k.endsWith("下属日常工作清单-工程.json"));
  if (key === undefined) throw new Error("no daily table");
  const doc = JSON.parse(files[key]!) as { records: unknown[] };
  doc.records = [{
    record_id: "recD1", 小事项: "税务-核对底稿", 未完编号: "U-W-00001-002", 大事项: "年度税务",
    负责人: ["负责人甲"], 协助人: [], 当前状态: ["正常开展中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    进度说明: "", "完成%": 0, 反馈日期: null, 计划完成日: "2026-01-08",
    ...over,
  }];
  files[key] = JSON.stringify(doc);
}

describe("a-005 postpone due:null 清日期", () => {
  it("未完事项：把 recI2 的计划完成时间清成 null，extras.previous.due 为原值", async () => {
    const { snap } = await world();
    const b = okBatch(plan(itemPostpone("recI2", null), snap));
    expect(recOf(b, "recI2")["计划完成时间"]).toBeNull();
    expect(extrasOf(plan(itemPostpone("recI2", null), snap)).previous).toMatchObject({
      due: "2026-01-04T09:00:00.000+08:00",
    });
  });
  it("大事项：清掉已有计划完成时间；原本就是 null → unchanged；空串仍 due_required", async () => {
    const { snap } = await world((f) => {
      const key = Object.keys(f).find((k) => k.endsWith("未完事项管理清单.json"));
      if (key === undefined) throw new Error("no pending");
      const doc = JSON.parse(f[key]!) as { records: Record<string, unknown>[] };
      const rec = doc.records.find((r) => r.record_id === "recC1");
      if (rec) rec["计划完成时间"] = "2026-01-10T09:00:00.000+08:00";
      f[key] = JSON.stringify(doc);
    });
    const b = okBatch(plan(itemPostpone("recC1", null), snap));
    expect(recOf(b, "recC1")["计划完成时间"]).toBeNull();
    expect(extrasOf(plan(itemPostpone("recC1", null), snap)).previous).toMatchObject({ due: "2026-01-10T09:00:00.000+08:00", caseId: "recC1" });
    const fresh = await world();
    expect(codeOf(plan(itemPostpone("recC1", null), fresh.snap))).toBe("unchanged");
    expect(codeOf(plan(itemPostpone("recC1", ""), fresh.snap))).toBe("due_required");
    expect(fieldOf(plan(itemPostpone("recC1", ""), fresh.snap))).toBe("due");
  });
  it("日常：清掉计划完成日；已是 null → unchanged；已完成 → not_found；空串 → due_required", async () => {
    const { snap } = await world(withDaily);
    const b = okBatch(plan(dailyPostpone("recD1", null), snap));
    const recs = textOf(b, "daily").records as { record_id: string; 计划完成日: unknown }[];
    expect(recs.find((x) => x.record_id === "recD1")?.["计划完成日"]).toBeNull();
    expect(extrasOf(plan(dailyPostpone("recD1", null), snap)).previous).toMatchObject({ due: "2026-01-08" });

    const already = await world((f) => withDaily(f, { 计划完成日: null }));
    expect(codeOf(plan(dailyPostpone("recD1", null), already.snap))).toBe("unchanged");

    const done = await world((f) => withDaily(f, { 当前状态: ["已完成"] }));
    expect(codeOf(plan(dailyPostpone("recD1", null), done.snap))).toBe("not_found");
    expect(codeOf(plan(dailyPostpone("recD1", ""), snap))).toBe("due_required");
  });
});
