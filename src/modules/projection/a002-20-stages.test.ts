// a-002-20 query {view:"stages"}：同链（D6）全部环节，createdAt 升序（同时刻按表序），含完成/取消，不含归档。
import { describe, expect, it } from "vitest";
import type { StagesResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";

const stages = (recordId: string) => query(projSnap(), { view: "stages", recordId }) as StagesResult;

describe("a-002-20 stages", () => {
  it("recI1 → recC1|税务 整链", () => {
    const r = stages("recI1");
    expect(r.view).toBe("stages");
    expect(r.chainKey).toBe("recC1|税务");
    expect(r.rows.map((x) => x.recordId)).toEqual(["recI14", "recI5", "recI1", "recI2", "recI6", "recI8"]);
  });
  it("recI9 → recC3|家：I12、I9、I13", () => { expect(stages("recI9").rows.map((x) => x.recordId)).toEqual(["recI12", "recI9", "recI13"]); });
  it("未挂大事项 recI3 → 只有自己", () => { expect(stages("recI3").rows.map((x) => x.recordId)).toEqual(["recI3"]); });
  it("不存在 → rows 空", () => { expect(stages("recNope").rows).toEqual([]); });
  it("行是 ItemRow（带 short/work/colorKey，标签跟大事项）", () => {
    expect(stages("recI4").rows[0]).toMatchObject({ short: "乙", work: "周报", primary: "工作", secondary: "重点" });
  });
});
