// 0.0.7 补：停用成员不进 options.peopleGroups 展开；people-local 里分组成员不动。
import { describe, expect, it } from "vitest";
import type { OptionsResult } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

describe("a-007 peopleGroups 停用成员", () => {
  it("停用者从展开里滤掉，再启用即恢复", () => {
    const local = (status: string) => JSON.stringify({
      schema: "bigcase-people-local/v1",
      people: [{ person_id: "p_002", status }],
      groups: [{ group_id: "g-br", name: "巴西团队", members: ["p_001", "p_002"], active: true }],
    });
    const ids = (status: string) => (query(projSnap((f) => { f[`${ROOT}/people-local.json`] = local(status); }), { view: "options" }) as OptionsResult).options.peopleGroups?.[0]?.memberIds;
    expect(ids("inactive")).toEqual(["p_001"]);
    expect(ids("active")).toEqual(["p_001", "p_002"]);
  });
});
