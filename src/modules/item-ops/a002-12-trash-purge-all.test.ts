// a-002-12 trash.purgeAll（全部清空）：一次 batch 去掉全部条目并归档，顺序保持；空回收站 → unchanged。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, hasKey, okBatch, textOf, world } from "../../../tests/a002/helpers";
import { SANDBOX } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const ALL: Op = { kind: "trash.purgeAll", expectRevision: 0 };
const addEntry = (f: Record<string, string>) => {
  const p = `${SANDBOX}/trash.json`;
  const doc = JSON.parse(f[p]!) as { entries: unknown[] };
  doc.entries.push({ trashId: "trash_old_2", kind: "case", type: "大事项", deletedAt: "2026-01-04T12:00:00.000Z", caseId: "recC9", itemIds: [], records: { recC9: { record_id: "recC9", 标题: "旧大事项" } } });
  f[p] = JSON.stringify(doc);
};

describe("a-002-12 trash.purgeAll", () => {
  it("两条一起去掉、一起归档（顺序同回收站）；主表不动", async () => {
    const { snap } = await world(addEntry);
    const r = plan(ALL, snap);
    const b = okBatch(r);
    expect(textOf(b, "trash").entries).toEqual([]);
    expect(hasKey(b, "pending")).toBe(false);
    const purged = b.appends?.[0];
    expect(purged?.target).toBe("purged");
    expect(purged?.target === "purged" ? purged.rows.map((x) => x["trashId"]) : []).toEqual(["trash_old_1", "trash_old_2"]);
    expect((extrasOf(r)["purged"] as { trashIds: string[] }).trashIds).toEqual(["trash_old_1", "trash_old_2"]);
  });
  it("回收站已空 → unchanged", async () => {
    const { snap } = await world((f) => { f[`${SANDBOX}/trash.json`] = JSON.stringify({ schema: "bigcase-trash/v1", seq: 1, entries: [] }); });
    expect(codeOf(plan(ALL, snap))).toBe("unchanged");
  });
});
