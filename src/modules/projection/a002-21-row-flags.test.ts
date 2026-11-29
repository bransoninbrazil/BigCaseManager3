// a-002-21 flow 行标记：needsSecondary（待补二级，PRD 3.2）、stageCount（同链未归档条数，悬窗入口）。
import { describe, expect, it } from "vitest";
import type { FlowResult, FlowSpec } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const ALL_OPEN: FlowSpec = { view: "flow", primary: null, priority: false, who: "all", status: "open" };
const row = (r: FlowResult, id: string) => { const x = r.rows.find((y) => y.recordId === id); if (!x) throw new Error(id); return x; };
const flow = (patch?: (f: Record<string, string>) => void) => query(projSnap(patch), ALL_OPEN) as FlowResult;

describe("a-002-21 needsSecondary / stageCount", () => {
  it("二级合法 → needsSecondary=false", () => {
    const r = flow();
    expect(row(r, "recI2").needsSecondary).toBe(false);
    expect(row(r, "recI11").needsSecondary).toBe(false);
  });
  it("二级为空 → true", () => { expect(row(flow((f) => editRecords(f, ROOT, { recI3: { 二级标签: [] } })), "recI3").needsSecondary).toBe(true); });
  it("二级不在该一级目录里 → true", () => { expect(row(flow((f) => editRecords(f, ROOT, { recI3: { 二级标签: ["家务"] } })), "recI3").needsSecondary).toBe(true); });
  it("挂大事项的看大事项的二级（I4 自身家务、跟 C2 → 重点）→ false", () => { expect(row(flow(), "recI4").needsSecondary).toBe(false); });
  it("stageCount：C1|税务 链 6 条（不含已删 I7）；I3 → 1；C3|家 → 3", () => {
    const r = flow();
    expect(row(r, "recI2").stageCount).toBe(6);
    expect(row(r, "recI3").stageCount).toBe(1);
    expect(row(r, "recI9").stageCount).toBe(3);
  });
});
