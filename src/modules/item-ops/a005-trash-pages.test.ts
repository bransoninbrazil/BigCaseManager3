// a-005 恢复 routine / routine-act / daily / daily-group；只删动作时若组已不在则连组一起恢复。
import { describe, expect, it } from "vitest";
import type { Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, hasKey, okBatch, textOf, world } from "../../../tests/a002/helpers";

const plan = planWith(clock);

const groupRec = {
  record_id: "recR1", 事项: "每日收尾清单", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  负责人: [], 协助人: [], 状态: [],
  例行规则: [{
    v: 330, id: "recR1#0", kind: "workdays", cycle: { kind: "every", every: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] },
    text: "工作日 18:00：填日报", time: "18:00", start: "2026-01-01", action: "填日报",
    owners: ["负责人甲"], helpers: [], tz: "America/Sao_Paulo",
  }],
};

function seedTrash(files: Record<string, string>, entry: Record<string, unknown>, routineRecords: unknown[] = []): void {
  const routineKey = Object.keys(files).find((k) => k.endsWith("例行管理事项.json"));
  const trashKey = Object.keys(files).find((k) => k.endsWith("/trash.json"));
  if (routineKey === undefined || trashKey === undefined) throw new Error("missing keys");
  const routine = JSON.parse(files[routineKey]!) as { records: unknown[] };
  routine.records = routineRecords;
  files[routineKey] = JSON.stringify(routine);
  const trash = JSON.parse(files[trashKey]!) as { entries: unknown[] };
  trash.entries = [entry, ...trash.entries];
  files[trashKey] = JSON.stringify(trash);
}

describe("a-005 例行/日常回收站恢复", () => {
  it("恢复 routine 组，组内动作一并回来", async () => {
    const { snap } = await world((f) => seedTrash(f, {
      trashId: "trash_r1", kind: "routine", type: "例行", deletedAt: "2026-01-05T12:00:00.000Z",
      itemIds: ["recR1"], records: { recR1: groupRec },
    }, []));
    const b = okBatch(plan({ kind: "trash.restore", expectRevision: 0, trashId: "trash_r1" }, snap));
    const recs = textOf(b, "routine").records as { record_id: string; 例行规则: unknown[] }[];
    expect(recs.find((r) => r.record_id === "recR1")?.["例行规则"]).toHaveLength(1);
    expect(textOf(b, "trash").entries.some((e: { trashId: string }) => e.trashId === "trash_r1")).toBe(false);
  });
  it("只删动作且组已不在时，连组一起恢复", async () => {
    const { snap } = await world((f) => seedTrash(f, {
      trashId: "trash_act1", kind: "routine-act", type: "例行", deletedAt: "2026-01-05T12:00:00.000Z",
      itemIds: ["recR1"], records: { recR1: groupRec },
    }, []));
    const b = okBatch(plan({ kind: "trash.restore", expectRevision: 0, trashId: "trash_act1" }, snap));
    const recs = textOf(b, "routine").records as { record_id: string; 例行规则: { id: string }[] }[];
    const g = recs.find((r) => r.record_id === "recR1");
    expect(g).toBeTruthy();
    expect(g?.["例行规则"].some((a) => a.id === "recR1#0")).toBe(true);
  });
  it("没有这条 trash → not_found；既有事项 trash 仍走原恢复，不进本页实现", async () => {
    const { snap } = await world();
    expect(codeOf(plan({ kind: "trash.restore", expectRevision: 0, trashId: "trash_nope" }, snap))).toBe("not_found");
    const item = okBatch(plan({ kind: "trash.restore", expectRevision: 0, trashId: "trash_old_1" }, snap));
    expect(hasKey(item, "pending")).toBe(true);
  });
});
