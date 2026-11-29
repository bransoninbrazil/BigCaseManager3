// a-003 query {view:"today"} 四档事项：设备时区分档、无 due 进 undated、机器人隐藏、取消/归档排除。夹具真值已预先算过。
import { describe, expect, it } from "vitest";
import type { TodayResult, TodaySpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const spec = (o: Partial<TodaySpec> = {}): TodaySpec => ({ view: "today", primary: null, priority: false, who: "all", ...o });
const today = (patch?: (f: Record<string, string>) => void, o?: Partial<TodaySpec>) => query(projSnap(patch), spec(o)) as TodayResult;
const cardIds = (r: TodayResult, bucket: TodayResult["cards"][number]["bucket"]) =>
  r.cards.find((c) => c.bucket === bucket)?.groups.flatMap((g) => g.rows.map((x) => x.recordId)) ?? [];

describe("a-003 today view 事项四档", () => {
  it("view 是 today，day 是设备日 2026-01-05；恰好 4 张卡，空卡也在", () => {
    const r = today();
    expect(r.view).toBe("today");
    expect(r.day).toBe("2026-01-05");
    expect(r.cards.map((c) => c.bucket)).toEqual(["overdue", "today", "tomorrow", "dayAfter"]);
  });
  it("分档：I2 已逾期，I1/I3 今天，I4 明天；I8 机器人隐藏；取消 I6、归档 I7 不进", () => {
    const r = today();
    expect(cardIds(r, "overdue")).toEqual(["recI2"]);
    expect([...cardIds(r, "today")].sort()).toEqual(["recI1", "recI3"]);
    expect(cardIds(r, "tomorrow")).toEqual(["recI4"]);
    expect(cardIds(r, "dayAfter")).toEqual([]);
    const all = r.cards.flatMap((c) => c.groups.flatMap((g) => g.rows.map((x) => x.recordId)));
    expect(all).not.toContain("recI8");
    expect(all).not.toContain("recI6");
    expect(all).not.toContain("recI7");
    expect(r.counts.botsHidden).toBe(1);
    expect(r.counts.visible).toBe(r.cards.reduce((n, c) => n + c.count, 0));
    expect(r.counts.visible).toBe(4);
  });
  it("无完成时间预期的 recI9/I11/I12 进 undated，不进四档；取消归档也不进 undated", () => {
    const r = today();
    const ids = r.undated.groups.flatMap((g) => g.rows.map((x) => x.recordId));
    expect(ids.sort()).toEqual(["recI11", "recI12", "recI9"]);
    expect(r.undated.count).toBe(3);
    expect(r.counts.undated).toBe(3);
    expect(ids).not.toContain("recI6");
    expect(ids).not.toContain("recI7");
    for (const id of ids) {
      expect(r.cards.flatMap((c) => c.groups.flatMap((g) => g.rows.map((x) => x.recordId)))).not.toContain(id);
    }
  });
  it("补一条 due 2026-01-08T09:00+08 → 后天（圣保罗 01-07）", () => {
    const r = today((f) => editRecords(f, ROOT, {}, [{
      record_id: "recI15", 标题: "后天-补行", 负责人: ["成员乙"], 协助人: [], 状态: ["进行中"],
      一级标签: ["工作"], 二级标签: ["乙公司"], 事项编号: "U-W-00006", 层级: ["事项"], 父事项: [],
      计划完成时间: "2026-01-08T09:00:00.000+08:00", 事项目标完成时间: null, 完成时间: null,
      创建时间: "2026-01-05T09:00:00.000+08:00", 任务属性: ["临时追加事项"], 跟进节奏: null, 备注: "",
      旧状态: "正常开展中", urgent: false, archived: false,
    }]));
    expect(cardIds(r, "dayAfter")).toEqual(["recI15"]);
  });
  it("已完成按圣保罗日分组，与 0.0.2 done 相同的四条", () => {
    const r = today();
    expect(r.done.map((d) => [d.day, d.rows.map((x) => x.recordId)])).toEqual([
      ["2026-01-03", ["recI13"]], ["2026-01-02", ["recI10"]], ["2026-01-01", ["recI5"]], ["2025-10-31", ["recI14"]],
    ]);
    expect(r.counts.done).toBe(4);
  });
  it("筛选：一级 个人 → undated I9/I12；重点 → 明天 I4；其他人的四档只有 I2", () => {
    const personal = today(undefined, { primary: "个人" });
    expect(personal.undated.groups.flatMap((g) => g.rows.map((x) => x.recordId)).sort()).toEqual(["recI12", "recI9"]);
    expect(personal.cards.reduce((n, c) => n + c.count, 0)).toBe(0);
    expect(cardIds(today(undefined, { priority: true }), "tomorrow")).toEqual(["recI4"]);
    const others = today(undefined, { who: "others" });
    expect(cardIds(others, "overdue")).toEqual(["recI2"]);
    expect(others.counts.visible).toBe(1);
  });
});
