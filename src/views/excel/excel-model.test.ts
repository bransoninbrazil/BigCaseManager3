import { describe, expect, it } from "vitest";
import type { ExcelRowVM } from "./excel-port";
import { checkAbbr, checkDate, checkTime, dueInput, formatExcelDate } from "./excel-format";
import { CASE_LOCKED_TEXT, cellText, commitCell, commitDue, commitPeople, labelsLocked, rhythmHintOf } from "./excel-cell-model";
const cols = { kind: "", primary: "", secondary: "", caseName: "", short: "", work: "", target: "", rhythm: "", due: "", status: "", note: "", owners: "", helpers: "" };
function row(p: Partial<ExcelRowVM> = {}): ExcelRowVM {
  return { recordId: "r1", kind: "未完事项", primary: "工作", secondary: "甲公司", caseId: "c1", caseName: "甲公司年审", short: "年审", work: "收资料",
    abbrOnly: false, target: null, rhythm: "", rhythmHint: null, due: null, status: "未开始", note: "", owners: ["负责人甲", "负责人乙"], helpers: [],
    ownerIds: [], helperIds: [], colorKey: "", cancelled: false, faded: false, revision: 1, cells: cols, ...p };
}

describe("formatExcelDate", () => {
  it("null 返回空串", () => {
    expect(formatExcelDate(null)).toBe("");
  });
  it("仅日期", () => {
    expect(formatExcelDate({ date: "2026-01-05", time: null })).toBe("1月5日");
  });
  it("日期加时间", () => {
    expect(formatExcelDate({ date: "2026-12-25", time: "09:30" })).toBe("12月25日 09:30");
  });
  it("非法日期返回空串", () => {
    expect(formatExcelDate({ date: "2026/01/05", time: null })).toBe("");
  });
});

describe("checkTime / checkDate", () => {
  it("空串合法", () => {
    expect(checkTime("")).toBeNull();
  });
  it("23:59 合法", () => {
    expect(checkTime("23:59")).toBeNull();
  });
  it("24:00 非法", () => {
    expect(checkTime("24:00")).toBe("时间格式不正确。");
  });
  it("9:3 非法", () => {
    expect(checkTime("9:3")).toBe("时间格式不正确。");
  });
  it("2026-13-01 非法", () => {
    expect(checkDate("2026-13-01")).toBe("日期格式不正确。");
  });
  it("2026-02-03 合法", () => {
    expect(checkDate("2026-02-03")).toBeNull();
  });
});

describe("dueInput / checkAbbr", () => {
  it("仅日期", () => {
    expect(dueInput("2026-01-05", "")).toBe("2026-01-05");
  });
  it("日期加时间", () => {
    expect(dueInput("2026-01-05", "08:00")).toBe("2026-01-05T08:00");
  });
  it("无日期返回 null", () => {
    expect(dueInput("", "08:00")).toBeNull();
  });
  it("简称含半角连字符", () => {
    expect(checkAbbr("甲-乙")).toBe("简称不能含「-」");
  });
  it("简称含破折号", () => {
    expect(checkAbbr("甲—乙")).toBe("简称不能含「-」");
  });
  it("简称含全角连字符", () => {
    expect(checkAbbr("甲－乙")).toBe("简称不能含「-」");
  });
  it("简称合法", () => {
    expect(checkAbbr("甲乙")).toBeNull();
  });
});

describe("cellText", () => {
  it("due 显示为 M月D日 HH:mm 且不含年份", () => {
    const text = cellText(row({ due: { date: "2026-01-05", time: "08:00" } }), "due");
    expect(text).toBe("1月5日 08:00");
    expect(text.includes("2026")).toBe(false);
  });
  it("owners 用顿号连接", () => {
    expect(cellText(row(), "owners")).toBe("负责人甲、负责人乙");
  });
  it("caseName 原样", () => {
    expect(cellText(row(), "caseName")).toBe("甲公司年审");
  });
});

describe("rhythmHintOf", () => {
  it("无 rhythm 时返回提示", () => {
    expect(rhythmHintOf(row({ rhythmHint: "每周跟进1次" }))).toBe("每周跟进1次");
  });
  it("有 rhythm 时返回 null", () => {
    expect(rhythmHintOf(row({ rhythm: "周一", rhythmHint: "每周跟进1次" }))).toBeNull();
  });
});

describe("labelsLocked", () => {
  it("有 caseId 时 primary 锁定", () => {
    expect(labelsLocked(row(), "primary")).toBe(true);
  });
  it("无 caseId 时 secondary 不锁定", () => {
    expect(labelsLocked(row({ caseId: null }), "secondary")).toBe(false);
  });
  it("work 不锁定", () => {
    expect(labelsLocked(row(), "work")).toBe(false);
  });
  it("锁定文案", () => {
    expect(CASE_LOCKED_TEXT).toBe("请到大事项修改");
  });
});

describe("commitCell", () => {
  it("简称含连字符报错", () => {
    expect(commitCell("short", "甲-乙")).toEqual({ ok: false, message: "简称不能含「-」" });
  });
  it("work 正常提交", () => {
    expect(commitCell("work", "出报告")).toEqual({ ok: true, patch: { work: "出报告" } });
  });
  it("rhythm 空白提交为 null", () => {
    expect(commitCell("rhythm", "  ")).toEqual({ ok: true, patch: { rhythm: null } });
  });
  it("caseName 清空提交 caseId 为 null", () => {
    expect(commitCell("caseName", "")).toEqual({ ok: true, patch: { caseId: null } });
  });
  it("status 合法值", () => {
    expect(commitCell("status", "完成")).toEqual({ ok: true, patch: { status: "完成" } });
  });
  it("status 非法值报错", () => {
    expect(commitCell("status", "做完了").ok).toBe(false);
  });
  it("target 日期提交", () => {
    expect(commitCell("target", "2026-02-01")).toEqual({ ok: true, patch: { target: "2026-02-01" } });
  });
});

describe("commitDue / commitPeople", () => {
  it("时间非法报错", () => {
    expect(commitDue("2026-01-05", "25:00")).toEqual({ ok: false, message: "时间格式不正确。" });
  });
  it("无日期有时间报错", () => {
    expect(commitDue("", "08:00").ok).toBe(false);
  });
  it("仅日期提交", () => {
    expect(commitDue("2026-01-05", "")).toEqual({ ok: true, patch: { due: "2026-01-05" } });
  });
  it("全空提交 null", () => {
    expect(commitDue("", "")).toEqual({ ok: true, patch: { due: null } });
  });
  it("owners 提交", () => {
    expect(commitPeople("owners", ["负责人甲"])).toEqual({ ok: true, patch: { owners: ["负责人甲"] } });
  });
});
