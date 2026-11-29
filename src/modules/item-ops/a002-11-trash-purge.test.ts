// a-002-11 trash.purge（彻底删除一条）：PRD 3.3——从 trash.json 去掉，整条进归档（Batch.appends），主表不动。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, fieldOf, hasKey, journalOf, okBatch, textOf, world } from "../../../tests/a002/helpers";
import { SANDBOX_HOME } from "../../../tests/fixtures/bc";

const plan = planWith(clock);
const purge = (trashId: string): Op => ({ kind: "trash.purge", expectRevision: 0, trashId });

describe("a-002-11 trash.purge", () => {
  it("trash.json 去掉该条；主表不在 batch；归档行 {purgedAt,trashId,entry}（不带 seq，repo 补）", async () => {
    const { snap } = await world();
    const original = (JSON.parse(snap.files.trash!.text!) as { entries: Record<string, unknown>[] }).entries[0]!;
    const r = plan(purge("trash_old_1"), snap);
    const b = okBatch(r);
    expect(textOf(b, "trash").entries).toEqual([]);
    expect(hasKey(b, "pending")).toBe(false);
    expect(b.appends).toEqual([{ target: "purged", day: "20260105", rows: [{ purgedAt: "2026-01-05T23:00:00.000+08:00", trashId: "trash_old_1", entry: original }] }]);
    expect(extrasOf(r)["purged"]).toEqual({ trashIds: ["trash_old_1"], file: `${SANDBOX_HOME}/_trash/bigcase-purged-20260105.jsonl` });
    expect(journalOf(b)).toMatchObject({ type: "delete", action: "purge", trash_ids: ["trash_old_1"] });
  });
  it("trashId 不存在 → not_found（field trashId）", async () => {
    const { snap } = await world();
    const r = plan(purge("trash_nope"), snap);
    expect([codeOf(r), fieldOf(r)]).toEqual(["not_found", "trashId"]);
  });
});
