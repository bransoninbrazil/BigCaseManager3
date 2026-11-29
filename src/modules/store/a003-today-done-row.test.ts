// a-003 TodayDoneRow：事项分支不得与 DoneRow.kind 交叉成 never，B 不用 as unknown as。
import { describe, expect, it } from "vitest";
import type { DoneRow, TodayDoneRow } from "./contract";

type ItemBranch = Extract<TodayDoneRow, { kind: "item" }>;
type CheckinBranch = Extract<TodayDoneRow, { kind: "routine" | "daily" }>;
type ItemIsNever = [ItemBranch] extends [never] ? true : false;
type HasRecordId = ItemBranch extends { recordId: string; doneAt: string | null } ? true : false;
type HasRowId = CheckinBranch extends { rowId: string; title: string } ? true : false;

function acceptItem(row: Omit<DoneRow, "kind"> & { kind: "item" }): TodayDoneRow {
  return row;
}

describe("a-003 TodayDoneRow 事项分支不是 never", () => {
  it("Omit kind 后标 kind:item，可直接赋给 TodayDoneRow，Extract 不是 never", () => {
    const itemNever: ItemIsNever = false;
    const hasRecordId: HasRecordId = true;
    const hasRowId: HasRowId = true;
    expect(itemNever).toBe(false);
    expect(hasRecordId).toBe(true);
    expect(hasRowId).toBe(true);
    void acceptItem;
  });
});
