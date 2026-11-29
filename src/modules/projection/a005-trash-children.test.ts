// a-005 回收站日常整组可展开：TrashRow.children 给出成员标题和 recordId。
import { describe, expect, it } from "vitest";
import type { TrashResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

describe("a-005 trash daily-group children", () => {
  it("kind daily-group 的行带 children；单条日常没有此键", () => {
    const r = query(projSnap((f) => {
      const p = `${ROOT}/trash.json`;
      const doc = JSON.parse(f[p]!) as { entries: unknown[] };
      doc.entries = [
        {
          trashId: "trash_dg1", kind: "daily-group", type: "日常", deletedAt: "2026-01-05T12:00:00.000Z",
          caseId: "recC1", itemIds: ["recD1", "recD2"],
          records: {
            recD1: { record_id: "recD1", 小事项: "税务-核对底稿", 大事项: "年度税务" },
            recD2: { record_id: "recD2", 小事项: "税务-已收口", 大事项: "年度税务" },
          },
        },
        {
          trashId: "trash_d1", kind: "daily", type: "日常", deletedAt: "2026-01-05T12:00:00.000Z",
          itemIds: ["recD3"],
          records: { recD3: { record_id: "recD3", 小事项: "未挂的杂事" } },
        },
      ];
      f[p] = JSON.stringify(doc);
    }), { view: "trash" }) as TrashResult;
    const g = r.rows.find((x) => x.trashId === "trash_dg1");
    expect(g?.title).toBe("年度税务");
    expect(g?.children).toEqual([
      { recordId: "recD1", title: "税务-核对底稿" },
      { recordId: "recD2", title: "税务-已收口" },
    ]);
    const one = r.rows.find((x) => x.trashId === "trash_d1");
    expect(one?.title).toBe("未挂的杂事");
    expect(one).not.toHaveProperty("children");
  });
});
