import { describe, expect, it } from "vitest";
import type { RoutineActVM, RoutineGroupVM } from "./routine-port";
import { actDraftOf, actPatch, emptyGroupDraft, groupDraftOf, groupPatch, newActDraft, validateAct, validateGroup } from "./routine-form-model";

const act = { rowId: "r1#1", recordId: "r1", actId: "r1#1", title: "发周报", text: "", rule: { kind: "weekly", weekdays: [5] }, ruleText: "每周五", time: "09:00", zone: "Asia/Shanghai", tz: "Asia/Shanghai", startDay: "2026-01-02", nextDay: "2026-01-09", owners: ["负责人甲"], helpers: [], ownerIds: ["p1"], helperIds: [], readOnly: false, primary: "工作", secondary: "", colorKey: "work", revision: 1 } as RoutineActVM;
const group = { recordId: "r1", name: "乙公司周会", note: null, primary: "工作", secondary: "", colorKey: "work", actCount: 1, acts: [act], revision: 1 } as RoutineGroupVM;

describe("routine-form-model", () => {
  it("newActDraft 默认值", () => {
    expect(newActDraft("2026-01-05")).toEqual({
      rule: { kind: "daily" },
      time: null,
      startDay: "2026-01-05",
      action: "",
      owners: [],
      helpers: [],
      ownerIds: [],
      helperIds: [],
      tz: "巴西",
    });
  });

  it("actDraftOf 映射", () => {
    expect(actDraftOf(act)).toMatchObject({ action: "发周报", tz: "中国", time: "09:00", ownerIds: ["p1"] });
    expect(actDraftOf({ ...act, tz: "system" }).tz).toBe("跟随系统");
  });

  it("actPatch 差异", () => {
    expect(actPatch(act, actDraftOf(act))).toEqual({});
    expect(actPatch(act, { ...actDraftOf(act), action: "发月报", tz: "越南" })).toEqual({ action: "发月报", tz: "越南" });
    expect(actPatch(act, { ...actDraftOf(act), ownerIds: ["p2"], owners: ["协助人乙"] })).toEqual({ ownerIds: ["p2"], owners: ["协助人乙"] });
    expect(actPatch(act, { ...actDraftOf(act), rule: { kind: "daily" } })).toEqual({ rule: { kind: "daily" } });
    expect(actPatch({ ...act, readOnly: true }, { ...actDraftOf(act), rule: { kind: "daily" } })).toEqual({});
  });

  it("groupPatch 与 emptyGroupDraft", () => {
    expect(groupPatch(group, { ...groupDraftOf(group), note: "备注" })).toEqual({ note: "备注" });
    expect(emptyGroupDraft("工作")).toEqual({ name: "", primary: "工作", secondary: "", note: null });
  });

  it("validateAct 与 validateGroup", () => {
    expect(validateAct({ ...newActDraft(""), action: "  " })).toEqual({ action: "请填写动作内容", startDay: "请选择开始日期" });
    expect(validateAct(actDraftOf(act))).toEqual({});
    expect(validateGroup(emptyGroupDraft(""))).toEqual({ name: "请填写例行名称", primary: "请选择一级" });
  });
});
