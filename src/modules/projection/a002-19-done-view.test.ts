// a-002-19 query {view:"done"}：PRD 3.2「已完成视图」——逐条、不限 7 天、按完成日（设备系统时区）分组、临时追加标「临」、可撤销。
import { describe, expect, it } from "vitest";
import type { DoneResult, DoneSpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const spec = (o: Partial<DoneSpec> = {}): DoneSpec => ({ view: "done", primary: null, priority: false, who: "all", ...o });
const done = (patch?: (f: Record<string, string>) => void, o?: Partial<DoneSpec>) => query(projSnap(patch), spec(o)) as DoneResult;
const ids = (r: DoneResult) => r.rows.map((x) => x.recordId);

describe("a-002-19 done view", () => {
  it("全部已完成逐条列（同链 I5/I14 都在），不限 7 天；按圣保罗日分组，日倒序", () => {
    const r = done();
    expect(r.view).toBe("done");
    expect(r.days.map((d) => [d.day, d.rows.map((x) => x.recordId)])).toEqual([
      ["2026-01-03", ["recI13"]], ["2026-01-02", ["recI10"]], ["2026-01-01", ["recI5"]], ["2025-10-31", ["recI14"]],
    ]);
    expect(ids(r)).toEqual(["recI13", "recI10", "recI5", "recI14"]);
    expect(r.counts.visible).toBe(4);
  });
  it("已取消、已删除不进；行带 doneAt / short / work / undoable", () => {
    const r = done();
    expect(ids(r)).not.toContain("recI6");
    expect(ids(r)).not.toContain("recI7");
    expect(r.rows.find((x) => x.recordId === "recI5")).toMatchObject({ doneAt: "2026-01-02T09:00:00.000+08:00", short: "税务", work: "整理票据", undoable: true, temp: false });
  });
  it("临时追加 → temp=true（界面标「临」）", () => {
    const r = done((f) => editRecords(f, ROOT, { recI3: { 状态: ["完成"], 完成时间: "2026-01-04T20:00:00.000+08:00" } }));
    expect(r.rows.find((x) => x.recordId === "recI3")).toMatchObject({ temp: true });
  });
  it("同一天内按完成时间倒序", () => {
    const r = done((f) => editRecords(f, ROOT, { recI10: { 完成时间: "2026-01-02T10:00:00.000+08:00" } }));
    expect(r.days.find((d) => d.day === "2026-01-01")?.rows.map((x) => x.recordId)).toEqual(["recI10", "recI5"]);
  });
  it("完成时间缺失 → 归入 day \"\"，排最后", () => {
    const r = done((f) => editRecords(f, ROOT, { recI14: { 完成时间: null } }));
    expect(r.days.at(-1)).toMatchObject({ day: "" });
    expect(r.days.at(-1)?.rows.map((x) => x.recordId)).toEqual(["recI14"]);
  });
  it("筛选同 flow：一级 个人 → I13；重点 → I10；其他人的 → 0", () => {
    expect(ids(done(undefined, { primary: "个人" }))).toEqual(["recI13"]);
    expect(ids(done(undefined, { priority: true }))).toEqual(["recI10"]);
    expect(done(undefined, { who: "others" }).counts.visible).toBe(0);
  });
  it("机器人负责的已完成不列，计入 botsHidden", () => {
    const r = done((f) => editRecords(f, ROOT, { recI8: { 状态: ["完成"], 完成时间: "2026-01-04T09:00:00.000+08:00" } }));
    expect(ids(r)).not.toContain("recI8");
    expect(r.counts.botsHidden).toBe(1);
  });
  it("visible === rows.length === Σ days.rows", () => {
    const r = done();
    expect(r.counts.visible).toBe(r.rows.length);
    expect(r.days.reduce((n, d) => n + d.rows.length, 0)).toBe(r.rows.length);
  });
});
