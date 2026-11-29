import { describe, it, expect } from "vitest";
import { TODAY_BUCKETS, TODAY_LEAVE_MS, judgeDrop, dropHint, dropMessage, groupLabel, type TodayDragSource } from "./today-layout";

const item: TodayDragSource = { kind: "item", bucket: "today", primary: "工作", secondary: "甲公司" };
const routine: TodayDragSource = { kind: "routine", bucket: "today", primary: "工作", secondary: "甲公司" };
const daily: TodayDragSource = { kind: "daily", bucket: "today", primary: "工作", secondary: "甲公司" };

describe("today-layout", () => {
  it("buckets 顺序、标题与淡出时长", () => {
    expect(TODAY_BUCKETS.map((b) => b.key)).toEqual(["overdue", "today", "tomorrow", "dayAfter"]);
    expect(TODAY_BUCKETS.map((b) => b.title)).toEqual(["已逾期", "今天", "明天", "后天"]);
    expect(TODAY_LEAVE_MS).toBe(600);
  });

  it("不能拖进已逾期", () => {
    expect(judgeDrop(item, { type: "bucket", bucket: "overdue" })).toEqual({ ok: false, reason: "overdue" });
    expect(judgeDrop(item, { type: "group", bucket: "overdue", primary: "工作", secondary: "乙公司" })).toEqual({ ok: false, reason: "overdue" });
  });

  it("可拖到明天/后天", () => {
    expect(judgeDrop(item, { type: "bucket", bucket: "tomorrow" })).toEqual({ ok: true });
    expect(judgeDrop({ ...item, kind: "temp" }, { type: "bucket", bucket: "dayAfter" })).toEqual({ ok: true });
  });

  it("临时追加可拖到其它二级改分组（解挂）", () => {
    expect(judgeDrop({ ...item, kind: "temp" }, { type: "group", bucket: "today", primary: "工作", secondary: "乙公司" })).toEqual({ ok: true });
    expect(judgeDrop({ ...item, kind: "temp" }, { type: "group", bucket: "tomorrow", primary: "个人", secondary: "" })).toEqual({ ok: true });
  });

  it("未完事项不能拖到别的二级（解挂会 case_required），同二级跨卡可以", () => {
    expect(judgeDrop(item, { type: "group", bucket: "today", primary: "工作", secondary: "乙公司" })).toEqual({ ok: false, reason: "case_required" });
    expect(judgeDrop(item, { type: "group", bucket: "tomorrow", primary: "个人", secondary: "甲公司" })).toEqual({ ok: false, reason: "case_required" });
    expect(judgeDrop(item, { type: "group", bucket: "tomorrow", primary: "工作", secondary: "甲公司" })).toEqual({ ok: true });
    expect(judgeDrop(item, { type: "group", bucket: "overdue", primary: "工作", secondary: "乙公司" })).toEqual({ ok: false, reason: "overdue" });
  });

  it("同位置不处理", () => {
    expect(judgeDrop(item, { type: "bucket", bucket: "today" })).toEqual({ ok: false, reason: "same_place" });
    expect(judgeDrop(item, { type: "group", bucket: "today", primary: "工作", secondary: "甲公司" })).toEqual({ ok: false, reason: "same_place" });
  });

  it("例行不能改分组、不能拖动", () => {
    expect(judgeDrop(routine, { type: "group", bucket: "today", primary: "工作", secondary: "乙公司" })).toEqual({ ok: false, reason: "routine_regroup" });
    expect(judgeDrop(routine, { type: "bucket", bucket: "tomorrow" })).toEqual({ ok: false, reason: "readonly_kind" });
  });

  it("日常不能拖动，overdue 先判", () => {
    expect(judgeDrop(daily, { type: "bucket", bucket: "tomorrow" })).toEqual({ ok: false, reason: "readonly_kind" });
    expect(judgeDrop(routine, { type: "bucket", bucket: "overdue" })).toEqual({ ok: false, reason: "overdue" });
  });

  it("dropMessage 文案", () => {
    expect(dropMessage("overdue")).toBe("不能拖进「已逾期」");
    expect(dropMessage("routine_regroup")).toBe("例行不能靠拖动改分组");
    expect(dropMessage("readonly_kind")).toBe("例行、日常不能拖动");
    expect(dropMessage("case_required")).toBe("未完事项要挂大事项，不能拖到别的二级");
    expect(dropMessage("same_place")).toBe("");
  });

  it("dropHint 短句：case_required 缩短，其余同 dropMessage", () => {
    expect(dropHint("case_required")).toBe("要挂大事项，不能跨二级");
    expect(dropHint("overdue")).toBe("不能拖进「已逾期」");
    expect(dropHint("readonly_kind")).toBe("例行、日常不能拖动");
  });

  it("groupLabel 文案", () => {
    expect(groupLabel("工作", "甲公司")).toBe("工作 › 甲公司");
    expect(groupLabel("个人", "")).toBe("个人 › 未分二级");
  });
});
