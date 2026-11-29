import { describe, expect, it } from "vitest";
import type { CaseRow } from "../../modules/store/contract";
import { EMPTY_DRAFT, NEW_ROW_ID, applyPatch, draftInput, draftRow, isEmptyDraft, missingOf, parseStored } from "./new-row-model";

const CASES = [{ caseId: "c1", name: "甲公司年审", primary: "工作", secondary: "甲公司", number: "", status: "进行中", archived: false, owners: [], revision: 1, colorKey: "k1" }] as unknown as CaseRow[];

describe("new-row-model", () => {
  it("EMPTY_DRAFT 默认值与 isEmptyDraft", () => {
    expect(EMPTY_DRAFT.kind).toBe("未完事项");
    expect(EMPTY_DRAFT.status).toBe("未开始");
    expect(isEmptyDraft(EMPTY_DRAFT)).toBe(true);
    expect(isEmptyDraft(applyPatch(EMPTY_DRAFT, { note: "x" }, CASES))).toBe(false);
  });

  it("missingOf 空草稿必填提示", () => {
    expect(missingOf(EMPTY_DRAFT)).toEqual({
      work: "简称或具体工作至少填一项",
      caseName: "未完事项须选所属事项",
      primary: "请选一级",
      due: "跟进节奏或计划完成至少填一项",
    });
  });

  it("挂大事项自动带出一级与二级", () => {
    const d = applyPatch(EMPTY_DRAFT, { caseId: "c1", work: "收资料", rhythm: "每周一" }, CASES);
    expect(d.primary).toBe("工作");
    expect(d.secondary).toBe("甲公司");
    expect(missingOf(d)).toEqual({});
  });

  it("临时追加须填负责人", () => {
    const d = applyPatch(EMPTY_DRAFT, { kind: "临时追加", primary: "个人", short: "体检", due: "2026-01-05" }, CASES);
    expect(missingOf(d)).toEqual({ owners: "临时追加须填负责人" });
    const d2 = applyPatch(d, { owners: ["负责人甲"] }, CASES);
    expect(missingOf(d2)).toEqual({});
    expect(draftInput(d2)).toEqual({
      kind: "临时追加",
      short: "体检",
      work: "",
      caseId: null,
      primary: "个人",
      secondary: "",
      owners: ["负责人甲"],
      helpers: [],
      due: "2026-01-05",
      target: null,
      rhythm: null,
      status: "未开始",
      note: "",
      urgent: false,
    });
  });

  it("简称不能含连接符", () => {
    const d = applyPatch(EMPTY_DRAFT, { short: "甲-乙" }, CASES);
    expect(missingOf(d).short).toBe("简称不能含「-」");
  });

  it("parseStored 解析日期与时间", () => {
    expect(parseStored("2026-01-05")).toEqual({ date: "2026-01-05", time: null });
    expect(parseStored("2026-01-05T08:30")).toEqual({ date: "2026-01-05", time: "08:30" });
    expect(parseStored("明天")).toBeNull();
    expect(parseStored(null)).toBeNull();
  });

  it("draftRow 生成表格行", () => {
    const d = applyPatch(EMPTY_DRAFT, { caseId: "c1", due: "2026-01-05T08:30", owners: ["负责人甲", "负责人乙"] }, CASES);
    const row = draftRow(d, CASES);
    expect(row.recordId).toBe(NEW_ROW_ID);
    expect(row.caseName).toBe("甲公司年审");
    expect(row.colorKey).toBe("k1");
    expect(row.due).toEqual({ date: "2026-01-05", time: "08:30" });
    expect(row.cells.owners).toBe("负责人甲、负责人乙");
  });
});
