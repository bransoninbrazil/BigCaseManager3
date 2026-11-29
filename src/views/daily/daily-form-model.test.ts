// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { describe, expect, it } from "vitest";
import type { CaseRow } from "../../modules/store/contract";
import type { DailyRowVM } from "./daily-port";
import { DAILY_STATUSES, dailyDraftOf, dailyPatch, newDailyDraft, validateDaily, withCase } from "./daily-form-model";

const c1 = { caseId: "c1", name: "甲公司年审", primary: "工作", secondary: "审计", colorKey: "work", revision: 1 } as unknown as CaseRow;
const c2 = { caseId: "c2", name: "乙公司申报", primary: "个人", secondary: "", colorKey: "personal", revision: 1 } as unknown as CaseRow;
const d1 = { recordId: "d1", name: "收资料", itemNumber: null, caseTitle: "甲公司年审", caseId: "c1", itemId: null, primary: "工作", secondary: "审计", colorKey: "work", owners: ["负责人甲"], helpers: [], ownerIds: ["p1"], helperIds: [], due: "2026-01-09", feedbackAt: null, progress: null, percent: 20, status: "正常开展中", statusRaw: "正常开展中", revision: 1 } as DailyRowVM;

describe("daily-form-model", () => {
  it("DAILY_STATUSES 固定六档", () => {
    expect(DAILY_STATUSES).toEqual(["未启动", "紧急进行中", "正常开展中", "延期", "已完成", "取消"]);
  });

  it("newDailyDraft 从大事项带出字段", () => {
    expect(newDailyDraft(c1, "个人")).toMatchObject({ caseId: "c1", primary: "工作", secondary: "审计", status: "未启动", name: "", percent: null });
    expect(newDailyDraft(null, "个人")).toMatchObject({ caseId: "", primary: "个人", secondary: "" });
  });

  it("withCase 改挂大事项", () => {
    expect(withCase(dailyDraftOf(d1), c2)).toMatchObject({ caseId: "c2", primary: "个人", secondary: "" });
  });

  it("dailyPatch 只输出变化字段", () => {
    expect(dailyPatch(d1, dailyDraftOf(d1))).toEqual({});
    expect(dailyPatch(d1, { ...dailyDraftOf(d1), percent: 50, status: "延期" })).toEqual({ percent: 50, status: "延期" });
    expect(dailyPatch(d1, { ...dailyDraftOf(d1), helperIds: ["p2"], helpers: ["协助人乙"] })).toEqual({ helperIds: ["p2"], helpers: ["协助人乙"] });
  });

  it("validateDaily 校验必填与百分比", () => {
    expect(validateDaily(newDailyDraft(null, "工作"))).toEqual({ caseId: "请选择大事项", name: "请填写小事项" });
    expect(validateDaily({ ...dailyDraftOf(d1), percent: 101 })).toEqual({ percent: "完成% 须为 0–100 的整数" });
    expect(validateDaily(dailyDraftOf(d1))).toEqual({});
  });
});
