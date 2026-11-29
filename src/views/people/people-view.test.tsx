// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApplyResult, Op, PeoplePageResult, PeopleRow, QueryResult, QuerySpec, Store } from "../../modules/store/contract";
import { all, cleanup, click, flush, q, show, type } from "../shared/dom-test";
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

const row = (h: HTMLElement, id: string): HTMLElement => q(h, `li.bcm2-people-row[data-id="${id}"]`) as HTMLElement;
const okBtn = (): HTMLElement => q(document.body, '.bcm2-confirm button[data-role="ok"], .bcm2-confirm button:not([data-role="cancel"])') as HTMLElement;

async function opened(m: ReturnType<typeof mount>): Promise<void> {
  await flush();
  await flush();
  void m;
}

describe("PeopleView", () => {
  it("打开时只发一次 people.scanDiff，读取不写", async () => {
    const m = mount();
    await opened(m);
    expect(m.ops.map((o) => o.kind)).toEqual(["people.scanDiff"]);
    expect(m.ops[0]).toMatchObject({ expectRevision: 5 });
    await act(async () => { m.emit({ reason: "load" }); });
    await flush();
    expect(m.ops.length).toBe(1);
    expect(m.queries.filter((v) => v === "people").length).toBeGreaterThan(1);
  });
  it("统计、显示名/本地名、标记、未识别、已停用折叠", async () => {
    const m = mount();
    await opened(m);
    const { h } = m;
    expect(q(h, ".bcm2-people-counts").textContent).toBe("共 4 人 · 1 个分组 · 1 条待飞书确认");
    const jia = row(h, "p1");
    expect(q(jia, ".bcm2-people-name").textContent).toBe("负责人甲");
    expect(q(jia, ".bcm2-people-local").textContent).toBe("甲");
    expect(q(jia, ".bcm2-people-aliases").textContent).toBe("阿甲");
    expect(q(jia, ".bcm2-people-row-groups").textContent).toBe("审计组");
    const yi = row(h, "pending:x1");
    expect(yi.getAttribute("data-pending")).toBe("true");
    expect(q(yi, ".bcm2-people-pending").textContent).toBe("未接飞书");
    expect(q(yi, ".bcm2-people-awaiting").textContent).toBe("待飞书确认");
    expect(yi.querySelector(".bcm2-people-local")).toBeNull();
    expect(q(row(h, "b1"), ".bcm2-people-bot").textContent).toBe("机器人");
    expect(q(h, 'li.bcm2-people-unknown[data-name="旧写法丁"]').textContent).toContain("2 处");
    expect(h.querySelector('li.bcm2-people-row[data-id="p3"]')).toBeNull();
    const fold = q(h, "button.bcm2-people-fold");
    expect(fold.textContent).toBe("已停用（1）");
    click(fold);
    expect(row(h, "p3").getAttribute("data-inactive")).toBe("true");
  });
  it("停用要二次确认；取消不写，确认发 people.update inactive", async () => {
    const m = mount();
    await opened(m);
    const sel = q(row(m.h, "p1"), "select.bcm2-people-status") as HTMLSelectElement;
    act(() => { sel.value = "inactive"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(q(document.body, ".bcm2-confirm").textContent).toContain("停用 负责人甲？");
    click(q(document.body, '.bcm2-confirm button[data-role="cancel"]'));
    expect(m.ops.length).toBe(1);
    act(() => { sel.value = "inactive"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    click(okBtn());
    await flush();
    expect(m.ops[1]).toMatchObject({ kind: "people.update", personId: "p1", inactive: true });
  });
  it("删除二次确认 → people.delete；撤销 → trash.restore", async () => {
    const m = mount({ reply: (op) => (op.kind === "people.delete" ? { ok: true, revision: 6, changed: [], trashId: "t9" } : { ok: true, revision: 6, changed: [] }) });
    await opened(m);
    click(q(row(m.h, "pending:x1"), 'button[data-role="delete"]'));
    expect(q(document.body, ".bcm2-confirm").textContent).toContain("进回收站，可恢复");
    click(okBtn());
    await flush();
    expect(m.ops[1]).toMatchObject({ kind: "people.delete", personId: "pending:x1" });
    click(q(document.body, "button.bcm2-toast-undo"));
    await flush();
    expect(m.ops[2]).toMatchObject({ kind: "trash.restore", trashId: "t9" });
  });
  it("新增：非人名被拒显示错误；成功清空", async () => {
    let n = 0;
    const m = mount({ reply: (op) => (op.kind === "people.create" && n++ === 0 ? { ok: false, error: { code: "not_a_person", field: "name" } } : { ok: true, revision: 6, changed: [], created: { recordId: "pending:x2" } }) });
    await opened(m);
    const name = q(m.h, "input.bcm2-people-new-name") as HTMLInputElement;
    type(name, "示例财务");
    type(q(m.h, "input.bcm2-people-new-aliases") as HTMLInputElement, "财务、记账");
    click(q(m.h, 'button[data-role="add-person"]'));
    await flush();
    expect(m.ops[1]).toEqual({ kind: "people.create", name: "示例财务", aliases: ["财务", "记账"], expectRevision: 5 });
    expect(q(m.h, ".bcm2-people-form-error").textContent).toBe("not_a_person");
    type(name, "负责人戊");
    click(q(m.h, 'button[data-role="add-person"]'));
    await flush();
    expect(m.h.querySelector(".bcm2-people-form-error")).toBeNull();
    expect(name.value).toBe("");
  });
  it("改姓名与别名", async () => {
    const m = mount();
    await opened(m);
    const r = row(m.h, "p1");
    click(q(r, 'button[data-role="edit"]'));
    type(q(r, "input.bcm2-people-aliases-input") as HTMLInputElement, "阿甲, 甲哥");
    click(q(r, 'button[data-role="save"]'));
    await flush();
    expect(m.ops[1]).toMatchObject({ kind: "people.update", personId: "p1", name: "甲", aliases: ["阿甲", "甲哥"] });
  });
  it("分组：新建、改成员、删除（确认）", async () => {
    const m = mount();
    await opened(m);
    type(q(m.h, "input.bcm2-people-group-new") as HTMLInputElement, "外勤组");
    click(q(m.h, 'button[data-role="add-group"]'));
    await flush();
    expect(m.ops[1]).toMatchObject({ kind: "people.groupCreate", name: "外勤组", memberIds: [] });
    const g = q(m.h, 'li.bcm2-people-group[data-id="g1"]') as HTMLElement;
    click(q(g, 'button[data-role="members"]'));
    expect(all(g, "label.bcm2-people-member").map((l) => l.getAttribute("data-id"))).toEqual(["p1", "pending:x1", "b1"]);
    click(q(g, 'label.bcm2-people-member[data-id="b1"] input'));
    click(q(g, 'button[data-role="save-group"]'));
    await flush();
    expect(m.ops[2]).toMatchObject({ kind: "people.groupUpdate", groupId: "g1", name: "审计组", memberIds: ["p1", "b1"] });
    click(q(m.h, 'li.bcm2-people-group[data-id="g1"] button[data-role="delete-group"]'));
    expect(q(document.body, ".bcm2-confirm").textContent).toContain("删除分组 审计组？");
    click(okBtn());
    await flush();
    expect(m.ops[3]).toMatchObject({ kind: "people.groupDelete", groupId: "g1" });
  });
  it("只读：所有写入置灰", async () => {
    const m = mount({ writable: false });
    await opened(m);
    const r = row(m.h, "p1");
    expect((q(r, "select.bcm2-people-status") as HTMLSelectElement).disabled).toBe(true);
    expect((q(r, 'button[data-role="edit"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q(r, 'button[data-role="delete"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q(m.h, 'button[data-role="add-person"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q(m.h, 'button[data-role="add-group"]') as HTMLButtonElement).disabled).toBe(true);
  });
  it("空人员库可以新增第一位成员", async () => {
    const m = mount({ result: page({ missing: true, missingText: undefined, rows: [], groups: [], unrecognized: [], counts: { people: 0, groups: 0, awaiting: 0 } }) });
    await opened(m);
    expect(q(m.h, ".bcm2-people-missing").textContent).toBe("当前人员库为空。");
    type(q(m.h, "input.bcm2-people-new-name") as HTMLInputElement, "负责人戊");
    expect((q(m.h, 'button[data-role="add-person"]') as HTMLButtonElement).disabled).toBe(false);
  });
});
