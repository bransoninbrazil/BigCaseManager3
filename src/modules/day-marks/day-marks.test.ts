// a-003 day-marks：只完成/跳过今天的标记；不进回收站；撤销带回原标记。夹具值取自 0.0.2 已有 recI10 条目真值。
import { describe, expect, it } from "vitest";
import { appendMark, findMark, removeMark, type DayMark, type DayMarksDoc } from "./contract";

const EXISTING: DayMark = {
  kind: "done", table: "pending", recordId: "recI10", actId: null, time: null,
  date: "2026-01-03", at: "2026-01-03T12:00:00.000Z",
  prev: { 状态: ["进行中"], 完成时间: null },
};

function doc(marks: DayMark[], seq = 1): DayMarksDoc {
  return { schema: "bigcase-day-marks/v1", seq, marks };
}

describe("a-003 day-marks findMark", () => {
  it("按 table+recordId+actId+date 找到已有 pending 完成标记（夹具 recI10）", () => {
    const d = doc([EXISTING]);
    expect(findMark(d, { table: "pending", recordId: "recI10", actId: null, date: "2026-01-03" })).toEqual(EXISTING);
  });
  it("日期或记录不匹配 → null", () => {
    const d = doc([EXISTING]);
    expect(findMark(d, { table: "pending", recordId: "recI10", actId: null, date: "2026-01-04" })).toBeNull();
    expect(findMark(d, { table: "pending", recordId: "recI1", actId: null, date: "2026-01-03" })).toBeNull();
  });
});

describe("a-003 day-marks appendMark", () => {
  it("给日常追加 kind skip，不改入参，新文档 marks 末尾多一条", () => {
    const base = doc([EXISTING]);
    const skip: DayMark = {
      kind: "skip", table: "daily", recordId: "recD1", actId: null, time: null,
      date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00",
      prev: {},
    };
    const next = appendMark(base, skip);
    expect(base.marks).toHaveLength(1);
    expect(next.marks).toEqual([EXISTING, skip]);
    expect(next.schema).toBe("bigcase-day-marks/v1");
  });
  it("给例行指定 actId 追加 kind done，带 prev", () => {
    const done: DayMark = {
      kind: "done", table: "routine", recordId: "recR1", actId: "actA", time: "09:00",
      date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00",
      prev: { 打卡: false },
    };
    const next = appendMark(doc([]), done);
    expect(next.marks).toEqual([done]);
    expect(findMark(next, { table: "routine", recordId: "recR1", actId: "actA", date: "2026-01-05" })).toEqual(done);
  });
  it("同一 table+recordId+actId+date+kind 已存在则不重复加", () => {
    const skip: DayMark = {
      kind: "skip", table: "daily", recordId: "recD1", actId: null, time: null,
      date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00", prev: {},
    };
    const once = appendMark(doc([]), skip);
    const twice = appendMark(once, { ...skip, at: "2026-01-05T23:10:00.000+08:00" });
    expect(twice.marks).toHaveLength(1);
    expect(twice.marks[0]).toEqual(skip);
  });
});

describe("a-003 day-marks removeMark（撤销带原状态）", () => {
  it("撤掉 skip 后文档不再有该标记，返回值带原 mark（含 prev）", () => {
    const skip: DayMark = {
      kind: "skip", table: "daily", recordId: "recD1", actId: null, time: null,
      date: "2026-01-05", at: "2026-01-05T23:00:00.000+08:00",
      prev: { 备注: "原样" },
    };
    const start = doc([EXISTING, skip]);
    const { doc: next, mark } = removeMark(start, { table: "daily", recordId: "recD1", actId: null, date: "2026-01-05" });
    expect(mark).toEqual(skip);
    expect(mark?.prev).toEqual({ 备注: "原样" });
    expect(next.marks).toEqual([EXISTING]);
    expect(start.marks).toHaveLength(2);
  });
  it("没有对应标记：文档不变，mark 为 null", () => {
    const start = doc([EXISTING]);
    const { doc: next, mark } = removeMark(start, { table: "daily", recordId: "recD1", actId: null, date: "2026-01-05" });
    expect(mark).toBeNull();
    expect(next.marks).toEqual([EXISTING]);
  });
});
