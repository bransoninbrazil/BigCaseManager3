// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApplyResult, Op, PeoplePageResult, PeopleRow, QueryResult, QuerySpec, Store } from "../../modules/store/contract";
import { cleanup, flush, q, show } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions, renderWithServices } from "../shared/testing";
import { PeopleView } from "./PeopleView";

afterEach(cleanup);

/** 只用占位名（负责人甲/乙、机器人甲），不含飞书 id / open_id / 电话 / 邮箱。 */
function person(p: Partial<PeopleRow> & { id: string; name: string }): PeopleRow {
  return { aliases: [], displayName: p.name, hasFeishuId: false, bot: false, inactive: false, pending: false, awaitingFeishu: false, groups: [], ...p };
}
const JIA = person({ id: "p1", name: "甲", displayName: "负责人甲", hasFeishuId: true, aliases: ["阿甲"], groups: ["g1"] });
const YI = person({ id: "pending:x1", name: "负责人乙", pending: true, awaitingFeishu: true });
const BOT = person({ id: "b1", name: "机器人甲", bot: true });
const OFF = person({ id: "p3", name: "负责人丙", inactive: true });

function page(p: Partial<PeoplePageResult> = {}): PeoplePageResult {
  return {
    view: "people", missing: false, rows: [JIA, YI, BOT, OFF],
    groups: [{ id: "g1", name: "审计组", memberIds: ["p1"], active: true }],
    unrecognized: [{ name: "旧写法丁", count: 2 }],
    counts: { people: 4, groups: 1, awaiting: 1 }, options: emptyOptions(), revision: 5, ...p,
  };
}

function mount(o: { writable?: boolean; result?: PeoplePageResult; reply?: (op: Op) => ApplyResult } = {}) {
  const ops: Op[] = [];
  const queries: string[] = [];
  const bag = createFakeStoreBag({
    source: { kind: o.writable === false ? "official-ro" : "sandbox", root: "", writable: o.writable !== false, sandboxExists: true },
    applyOp: async (op) => { ops.push(op); return o.reply ? o.reply(op) : { ok: true, revision: 6, changed: [] }; },
  });
  const query = ((s: QuerySpec): QueryResult => {
    queries.push(s.view);
    return s.view === "people" ? (o.result ?? page()) : bag.store.query(s);
  }) as Store["query"];
  const store: Store = { ...bag.store, query };
  const h = show(renderWithServices(store, createFakeClock(), createElement(PeopleView, {})));
  return { h, ops, queries, emit: bag.emit };
}


async function opened(m: ReturnType<typeof mount>): Promise<void> {
  await flush();
  await flush();
  void m;
}

describe("PeopleView 只读（A 补 04:40）", () => {
  it("只读数据源不发 people.scanDiff，差异单照常只读显示", async () => {
    const m = mount({ writable: false });
    await opened(m);
    expect(m.ops.length).toBe(0);
    expect(m.queries.filter((v) => v === "people").length).toBeGreaterThan(0);
    expect(q(m.h, 'li.bcm2-people-unknown[data-name="旧写法丁"]').textContent).toContain("2 处");
    expect(q(m.h, ".bcm2-people-counts").textContent).toBe("共 4 人 · 1 个分组 · 1 条待飞书确认");
  });
});
