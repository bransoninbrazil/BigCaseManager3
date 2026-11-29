// a-003 day.check / day.skip / day.undo：只改 day-marks，不进回收站；date 用设备日。人名只用负责人甲。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, hasKey, journalOf, okBatch, textOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);
const check = (table: "routine" | "daily", recordId: string, actId: string | null): Op =>
  ({ kind: "day.check", expectRevision: 0, ref: { table, recordId, actId } });
const skip = (table: "routine" | "daily", recordId: string, actId: string | null): Op =>
  ({ kind: "day.skip", expectRevision: 0, ref: { table, recordId, actId } });
const undo = (table: "routine" | "daily", recordId: string, actId: string | null, mark: "done" | "skip"): Op =>
  ({ kind: "day.undo", expectRevision: 0, ref: { table, recordId, actId }, mark });

function withRoutine(files: Record<string, string>): void {
  // world() keys are sandbox paths; patch after raw load. Fallback: find key ending with 例行管理事项.json
  const key = Object.keys(files).find((k) => k.endsWith("例行管理事项.json"));
  if (key === undefined) throw new Error("no routine table");
  const doc = JSON.parse(files[key]!) as { records: unknown[] };
  doc.records = [{
    record_id: "recR1", 事项: "每日收尾清单", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: ["负责人甲"], 协助人: [], 状态: [],
    例行规则: [{
      text: "工作日 18:00：提示填表人填日报", kind: "workdays", time: "18:00", v: 330, id: "recR1#2",
      cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] }, start: "2026-01-01",
      action: "提示填表人填日报", owners: ["负责人甲"], helpers: [], person_ids: { owners: ["p_001"], helpers: [] },
      tz: "America/Sao_Paulo",
    }],
  }];
  files[key] = JSON.stringify(doc);
}

describe("a-003 day.check / skip / undo", () => {
  it("打卡今天：写入 kind done，date 为设备日 2026-01-05，不写 trash；日志 day_mark action check", async () => {
    const { snap } = await world(withRoutine);
    const b = okBatch(plan(check("routine", "recR1", "recR1#2"), snap));
    expect(hasKey(b, "trash")).toBe(false);
    const marks = textOf(b, "dayMarks").marks as { kind: string; date: string; table: string; recordId: string; actId: string }[];
    expect(marks.some((m) => m.kind === "done" && m.table === "routine" && m.recordId === "recR1" && m.actId === "recR1#2" && m.date === "2026-01-05")).toBe(true);
    expect(journalOf(b)).toMatchObject({ type: "day_mark", record_id: "recR1", action: "check" });
  });
  it("跳过今天：kind skip，不进回收站", async () => {
    const { snap } = await world(withRoutine);
    const b = okBatch(plan(skip("routine", "recR1", "recR1#2"), snap));
    expect(hasKey(b, "trash")).toBe(false);
    const marks = textOf(b, "dayMarks").marks as { kind: string; date: string }[];
    expect(marks.some((m) => m.kind === "skip" && m.date === "2026-01-05")).toBe(true);
    expect(journalOf(b)).toMatchObject({ type: "day_mark", action: "skip" });
  });
  it("撤销 skip：标记消失，日志 day_mark action undo，before 带原 mark", async () => {
    const { snap } = await world((f) => {
      withRoutine(f);
      const key = Object.keys(f).find((k) => k.endsWith("day-marks.json"));
      if (key === undefined) throw new Error("no day-marks");
      const doc = JSON.parse(f[key]!) as { marks: unknown[] };
      doc.marks.push({
        kind: "skip", table: "routine", recordId: "recR1", actId: "recR1#2", time: "18:00",
        date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00", prev: { 备注: "原样" },
      });
      f[key] = JSON.stringify(doc);
    });
    const b = okBatch(plan(undo("routine", "recR1", "recR1#2", "skip"), snap));
    const marks = textOf(b, "dayMarks").marks as { recordId: string; date: string; kind: string }[];
    expect(marks.some((m) => m.recordId === "recR1" && m.date === "2026-01-05" && m.kind === "skip")).toBe(false);
    expect(journalOf(b)).toMatchObject({ type: "day_mark", action: "undo", before: { kind: "skip", prev: { 备注: "原样" } } });
  });
});

describe("a-003 routine_regroup", () => {
  it("对例行发 item.move → routine_regroup", async () => {
    const { snap } = await world(withRoutine);
    const op: Op = {
      kind: "item.move", expectRevision: 0, ref: { recordId: "recR1" },
      to: { caseId: null, primary: "工作", secondary: "乙公司" },
    };
    expect(codeOf(plan(op, snap))).toBe("routine_regroup");
  });
});
