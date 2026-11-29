// a-005 Options.peopleGroups 只读 people-local；不写 people.json。
import { describe, expect, it } from "vitest";
import type { OptionsResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

describe("a-005 peopleGroups", () => {
  it("读 people-local 的 active 分组，停用的不要", () => {
    const r = query(projSnap((f) => {
      f[`${ROOT}/people-local.json`] = JSON.stringify({
        schema: "bigcase-people-local/v1",
        people: [],
        groups: [
          { group_id: "g-br", name: "巴西团队", members: ["p_001", "p_002"], active: true },
          { group_id: "g-old", name: "停用组", members: ["p_003"], active: false },
        ],
      });
    }), { view: "options" }) as OptionsResult;
    expect(r.options.peopleGroups).toEqual([
      { id: "g-br", name: "巴西团队", memberIds: ["p_001", "p_002"] },
    ]);
  });
});
