// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApplyResult, ExcelSpec, Op, Options } from "../../modules/store/contract";
import { all, cleanup, click, flush, q, show, type } from "../shared/dom-test";
import { createFakeClock, renderWithServices } from "../shared/testing";
import { createPagePrefs, DEFAULT_EXCEL_PREFS } from "../shared/page-prefs";
import { createExcelStore, excelResult, excelRow } from "./excel-testing";
import { emptyOptions } from "../shared/testing";
import { ExcelView } from "./ExcelView";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const R1 = excelRow({ recordId: "r1", work: "收资料", due: { date: "2026-01-05", time: "08:30" } });
const R2 = excelRow({ recordId: "r2", work: "出报告", rhythm: "", rhythmHint: "每周跟进1次", status: "取消", cancelled: true, faded: true });
function mount(o: { writable?: boolean; reply?: (op: Op) => ApplyResult; rows?: (s: ExcelSpec) => ReturnType<typeof excelRow>[]; options?: Options } = {}) {
  const ops: Op[] = [];
  const bag = createExcelStore({
    writable: o.writable ?? true,
    query: (s) => excelResult(o.rows ? o.rows(s) : [R1, R2], { botsHidden: 1, ...(o.options ? { options: o.options } : {}) }),
    applyOp: async (op) => { ops.push(op); return o.reply ? o.reply(op) : { ok: true, revision: 2, changed: [] }; },
  });
  const prefs = createPagePrefs("excel", DEFAULT_EXCEL_PREFS);
  const h = show(renderWithServices(bag.store, createFakeClock(), createElement(ExcelView, { prefs })));
  return { h, ops, specs: bag.specs, prefs };
}
const dbl = (el: Element): void => { act(() => { el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); }); };
function press(el: Element, init: KeyboardEventInit): void { act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); }); }
describe("ExcelView", () => {
  it("首次查询与渲染", () => {
    const { h, specs } = mount();
    expect(specs[0]).toMatchObject({ view: "excel", who: "all", status: "open", search: "", sort: null, filters: {} });
    const rows = all(h, "tr.bcm2-xl-row");
    expect(rows.length).toBe(2);
    const r1 = q(h, 'tr.bcm2-xl-row[data-record-id="r1"]');
    const dueCell = q(r1, 'td.bcm2-xl-cell[data-col="due"] .bcm2-xl-text');
    expect(dueCell.textContent).toBe("1月5日 08:30");
    expect(h.textContent ?? "").not.toContain("2026-01-05");
    const r2 = q(h, 'tr.bcm2-xl-row[data-record-id="r2"]');
    expect(r2.getAttribute("data-cancelled")).toBe("true");
    const rhythmCell = q(r2, 'td.bcm2-xl-cell[data-col="rhythm"] .bcm2-xl-hint');
    expect(rhythmCell.textContent).toBe("每周跟进1次");
    expect(q(h, ".bcm2-xl-count").textContent).toBe("2 条");
    expect(q(h, ".bcm2-xl-bots")).toBeTruthy();
    expect(q(r1, 'td.bcm2-xl-cell[data-col="work"]').getAttribute("data-freeze")).toBe("both");
    expect(q(r1, 'td.bcm2-xl-cell[data-col="kind"]').getAttribute("data-freeze")).toBe("wide");
    expect(q(r1, 'td.bcm2-xl-cell[data-col="due"]').getAttribute("data-freeze")).toBeNull();
  });
  it("状态档与谁记偏好", () => {
    const { h, specs, prefs } = mount();
    click(q(h, 'button.bcm2-chip[data-status="all"]'));
    expect(specs[specs.length - 1]?.status).toBe("all");
    expect(prefs.get().status).toBe("all");
    click(q(h, '[data-who="mine"]'));
    expect(prefs.get().who).toBe("mine");
    type(q(h, "input.bcm2-xl-search") as HTMLInputElement, "报告");
    expect(prefs.get().search).toBe("报告");
  });
  it("逐格写", async () => {
    const { h, ops } = mount();
    const r1 = q(h, 'tr.bcm2-xl-row[data-record-id="r1"]');
    const cell = q(r1, 'td.bcm2-xl-cell[data-col="work"]');
    dbl(cell);
    const input = q(cell, "input.bcm2-xl-input") as HTMLInputElement;
    type(input, "收资料补");
    press(input, { key: "Enter" });
    await flush();
    expect(ops[0]).toMatchObject({ kind: "item.update", ref: { recordId: "r1" }, patch: { work: "收资料补" } });
  });
  it("只读", () => {
    const { h } = mount({ writable: false });
    const r1 = q(h, 'tr.bcm2-xl-row[data-record-id="r1"]');
    const cell = q(r1, 'td.bcm2-xl-cell[data-col="work"]');
    dbl(cell);
    expect(cell.querySelector("input.bcm2-xl-input")).toBeNull();
    expect((q(h, "button.bcm2-xl-add") as HTMLButtonElement).disabled).toBe(true);
  });
  it("移出视图提示", async () => {
    let gone = false;
    const { h } = mount({ rows: () => (gone ? [R2] : [R1, R2]) });
    const r1 = q(h, 'tr.bcm2-xl-row[data-record-id="r1"]');
    const cell = q(r1, 'td.bcm2-xl-cell[data-col="work"]');
    dbl(cell);
    const input = q(cell, "input.bcm2-xl-input") as HTMLInputElement;
    type(input, "收资料补");
    gone = true;
    press(input, { key: "Enter" });
    await flush();
    expect(document.body.textContent ?? "").toContain("已移出当前视图");
  });
  it("新行", () => {
    const { h, ops } = mount();
    click(q(h, "button.bcm2-xl-add"));
    expect(q(h, 'tr[data-new="true"]')).toBeTruthy();
    expect(ops.length).toBe(0);
    expect(all(h, ".bcm2-xl-cell-error").length).toBeGreaterThanOrEqual(1);
  });
  it("下载/上传恢复（0.0.7）：下载只读也可用，上传只读置灰", () => {
    const { h } = mount({ writable: false });
    expect((q(h, "button[data-role=download]") as HTMLButtonElement).disabled).toBe(false);
    expect((q(h, "button[data-role=upload]") as HTMLButtonElement).disabled).toBe(true);
  });
  it("一级 chip 带颜色变量", () => {
    const { h } = mount({ options: emptyOptions({ primaries: ["工作"], primaryColors: { 工作: "c1" }, priorityColorKey: "c2" }) });
    const chip = q(h, 'button.bcm2-chip[data-primary="工作"]') as HTMLElement;
    expect(chip.getAttribute("data-color")).toBe("c1");
    expect(chip.style.getPropertyValue("--bcm2-c")).toBe("var(--bcm2-color-c1)");
    expect(q(h, "button.bcm2-chip[data-role=priority]").getAttribute("data-color")).toBe("c2");
  });
  it("筛选卡端到端：取消一项→查询带 filters、偏好记住、漏斗亮", () => {
    const { h, specs, prefs } = mount({ rows: (s) => (s.filters.work ? [R1] : [R1, R2]) });
    const th = q(h, 'th.bcm2-xl-th[data-col="work"]');
    click(q(th, "button.bcm2-xl-funnel"));
    const card = q(h, ".bcm2-xl-filter");
    expect(all(card, "label.bcm2-xl-filter-opt").length).toBe(2);
    click(q(card, 'label.bcm2-xl-filter-opt[data-value="出报告"] input'));
    click(q(card, "button.bcm2-xl-filter-ok"));
    expect(specs[specs.length - 1]?.filters).toEqual({ work: ["收资料"] });
    expect(prefs.get().filters).toEqual({ work: ["收资料"] });
    expect(h.querySelector(".bcm2-xl-filter")).toBeNull();
    expect(q(th, "button.bcm2-xl-funnel").getAttribute("data-active")).toBe("true");
    expect(all(h, "tr.bcm2-xl-row").length).toBe(1);
    click(q(th, "button.bcm2-xl-funnel"));
    click(q(h, "button.bcm2-xl-filter-clear"));
    expect(specs[specs.length - 1]?.filters).toEqual({});
    expect(all(h, "tr.bcm2-xl-row").length).toBe(2);
  });
  it("挂大事项的一二级锁定：提示「请到大事项修改」，不开下拉不写", () => {
    const { h, ops } = mount();
    const cell = q(q(h, 'tr.bcm2-xl-row[data-record-id="r1"]'), 'td.bcm2-xl-cell[data-col="primary"]');
    expect(cell.getAttribute("data-locked")).toBe("true");
    dbl(cell);
    expect(q(cell, "p.bcm2-xl-cell-error").textContent).toBe("请到大事项修改");
    expect(h.querySelector(".bcm2-xl-pop")).toBeNull();
    expect(ops.length).toBe(0);
  });
  it("数据层拒绝 case_labels_locked：错误落在格上", async () => {
    const R3 = excelRow({ recordId: "r3", caseId: null, caseName: "" });
    const { h } = mount({
      rows: () => [R3],
      options: emptyOptions({ primaries: ["工作", "生活"] }),
      reply: () => ({ ok: false, error: { code: "case_labels_locked" } }),
    });
    const cell = q(h, 'td.bcm2-xl-cell[data-col="primary"]');
    dbl(cell);
    click(q(h, 'li[data-value="生活"] button.bcm2-xl-option'));
    await flush();
    expect(q(cell, "p.bcm2-xl-cell-error")).toBeTruthy();
    expect(q(h, 'tr.bcm2-xl-row[data-record-id="r3"]').getAttribute("data-state")).toBeNull();
  });
  it("清空跟进节奏且无预期 → due_required 落在节奏格", async () => {
    const R3 = excelRow({ recordId: "r3", rhythm: "每周一", due: null });
    const { h, ops } = mount({ rows: () => [R3], reply: () => ({ ok: false, error: { code: "due_required" } }) });
    const cell = q(h, 'td.bcm2-xl-cell[data-col="rhythm"]');
    dbl(cell);
    const input = q(cell, "input.bcm2-xl-input") as HTMLInputElement;
    type(input, "");
    press(input, { key: "Enter" });
    await flush();
    expect(ops[0]).toMatchObject({ kind: "item.update", ref: { recordId: "r3" } });
    expect(q(cell, "p.bcm2-xl-cell-error")).toBeTruthy();
  });
  it("移出视图后撤销：回写旧值（已挂大事项不带一二级）", async () => {
    let gone = false;
    const prevItem = { recordId: "r1", kind: "未完事项" as const, short: "", work: "收资料", caseId: "c1", primary: "工作", secondary: "甲公司", owners: ["负责人甲"], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false };
    const { h, ops } = mount({
      rows: () => (gone ? [R2] : [R1, R2]),
      reply: (op) => (op.kind === "item.update" && ops.length === 1
        ? ({ ok: true, revision: 2, changed: [], previous: { primary: "工作", secondary: "甲公司", caseId: "c1", due: null, item: prevItem } } as unknown as ApplyResult)
        : { ok: true, revision: 3, changed: [] }),
    });
    const cell = q(q(h, 'tr.bcm2-xl-row[data-record-id="r1"]'), 'td.bcm2-xl-cell[data-col="work"]');
    dbl(cell);
    const input = q(cell, "input.bcm2-xl-input") as HTMLInputElement;
    type(input, "收资料补");
    gone = true;
    press(input, { key: "Enter" });
    await flush();
    click(q(document.body, "button.bcm2-toast-undo"));
    await flush();
    expect(ops[1]).toMatchObject({ kind: "item.update", ref: { recordId: "r1" }, patch: { work: "收资料" } });
    const patch = (ops[1] as { patch: Record<string, unknown> }).patch;
    expect("primary" in patch).toBe(false);
    expect("secondary" in patch).toBe(false);
  });
  it("负责人多选 + 分组展开成员", async () => {
    const people = [
      { id: "p1", name: "负责人甲", aliases: [], bot: false, inactive: false },
      { id: "p2", name: "负责人乙", aliases: [], bot: false, inactive: false },
      { id: "p3", name: "机器人丙", aliases: [], bot: true, inactive: false },
    ];
    const { h, ops } = mount({ options: emptyOptions({ people, peopleGroups: [{ id: "g1", name: "审计组", memberIds: ["p2", "p3"] }] }) });
    const cell = q(q(h, 'tr.bcm2-xl-row[data-record-id="r1"]'), 'td.bcm2-xl-cell[data-col="owners"]');
    dbl(cell);
    expect(all(h, ".bcm2-xl-options li[role=option]").map((li) => li.getAttribute("data-value"))).toEqual(["负责人甲", "负责人乙", "group:g1"]);
    click(q(h, 'li[data-value="group:g1"] button.bcm2-xl-option'));
    await flush();
    expect(ops[0]).toMatchObject({ kind: "item.update", patch: { owners: ["负责人甲", "负责人乙"] } });
    expect(h.querySelector(".bcm2-xl-pop")).toBeTruthy();
  });
  it("手机宽 <640 只读横滚", () => {
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m === "(max-width: 639px)", media: m, addEventListener() {}, removeEventListener() {} }));
    const { h, ops } = mount();
    expect(q(h, "div.bcm2-xl").getAttribute("data-narrow")).toBe("true");
    const cell = q(q(h, 'tr.bcm2-xl-row[data-record-id="r1"]'), 'td.bcm2-xl-cell[data-col="work"]');
    dbl(cell);
    expect(cell.querySelector("input.bcm2-xl-input")).toBeNull();
    expect((q(h, "button.bcm2-xl-add") as HTMLButtonElement).disabled).toBe(true);
    expect(ops.length).toBe(0);
  });
  it("<640 工具条：动作收进「更多」菜单，筛选/状态/搜索留在外面", () => {
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m === "(max-width: 639px)", media: m, addEventListener() {}, removeEventListener() {} }));
    const { h } = mount();
    const bar = q(h, ".bcm2-xl-toolbar");
    expect(bar.querySelector(".bcm2-xl-actions")).toBeNull();
    expect(q(bar, ".bcm2-xl-primary")).toBeTruthy();
    expect(q(bar, ".bcm2-xl-who")).toBeTruthy();
    expect(q(bar, ".bcm2-xl-status")).toBeTruthy();
    expect(q(bar, "input.bcm2-xl-search")).toBeTruthy();
    const more = q(bar, "span.bcm2-xl-more > button.bcm2-icon[data-role=more]");
    expect(more.getAttribute("aria-label")).toBe("更多");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(bar.querySelector(".bcm2-menu")).toBeNull();
    click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const menu = q(bar, "span.bcm2-xl-more > div.bcm2-menu[role=menu][data-state=open]");
    expect(all(menu, "button.bcm2-menu-item[role=menuitem]").map((b) => b.getAttribute("data-role"))).toEqual(["to-list", "new-item", "new-case", "download", "upload"]);
    expect((q(menu, "[data-role=download]") as HTMLButtonElement).disabled).toBe(false);
    expect((q(menu, "[data-role=upload]") as HTMLButtonElement).disabled).toBe(true);
    expect((q(menu, "[data-role=new-item]") as HTMLButtonElement).disabled).toBe(true);
    expect((q(menu, "[data-role=to-list]") as HTMLButtonElement).disabled).toBe(false);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(bar.querySelector(".bcm2-menu")).toBeNull();
  });
  it("<640「更多」菜单键盘（无障碍 3）：打开聚焦首项，↓ 走（跳过置灰、循环）、Esc 关并还焦点", () => {
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m === "(max-width: 639px)", media: m, addEventListener() {}, removeEventListener() {} }));
    const { h } = mount();
    const more = q(h, "span.bcm2-xl-more > button.bcm2-icon[data-role=more]");
    act(() => more.focus());
    click(more);
    expect((document.activeElement as HTMLElement).getAttribute("data-role")).toBe("to-list");
    act(() => { document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })); });
    expect((document.activeElement as HTMLElement).getAttribute("data-role")).toBe("download"); // <640 只读：新建/上传置灰被跳过
    act(() => { document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })); });
    expect((document.activeElement as HTMLElement).getAttribute("data-role")).toBe("to-list");
    act(() => { document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(h.querySelector(".bcm2-xl-more .bcm2-menu")).toBeNull();
    expect(document.activeElement).toBe(more);
  });
  it("宽窗不出「更多」", () => {
    const { h } = mount();
    expect(h.querySelector(".bcm2-xl-more")).toBeNull();
    expect(all(h, ".bcm2-xl-actions > button").map((b) => b.getAttribute("data-role"))).toEqual(["to-list", "new-item", "new-case", "download", "upload"]);
  });
});
