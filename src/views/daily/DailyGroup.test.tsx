// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { all, cleanup, click, key, q, show } from "../shared/dom-test";
import type { CaseRow } from "../../modules/store/contract";
import type { DailyGroupVM, DailyRowVM } from "./daily-port";
import { DailyGroup, type DailyGroupProps } from "./DailyGroup";
afterEach(cleanup);
const c1 = { caseId: "c1", name: "甲公司年审", primary: "工作", secondary: "审计", colorKey: "work", revision: 1 } as unknown as CaseRow;
const c2 = { caseId: "c2", name: "乙公司申报", primary: "个人", secondary: "", colorKey: "personal", revision: 1 } as unknown as CaseRow;
const d1 = { recordId: "d1", name: "收资料", itemNumber: null, caseTitle: "甲公司年审", caseId: "c1", itemId: null, primary: "工作", secondary: "审计", colorKey: "work", owners: ["负责人甲"], helpers: [], ownerIds: ["p1"], helperIds: [], due: "2026-01-09", feedbackAt: null, progress: null, percent: 20, status: "正常开展中", statusRaw: "正常开展中", revision: 1 } as DailyRowVM;
const d2 = { ...d1, recordId: "d2", name: "出报告", itemNumber: "3", percent: null, due: null, feedbackAt: "2026-01-10", owners: [], status: null, progress: "等客户" } as DailyRowVM;
const g1 = { key: "c1", caseId: "c1", caseName: "甲公司年审", case: c1, colorKey: "work", rows: [d1, d2], primary: "工作", secondary: "审计" } as DailyGroupVM;
const gu = { key: "", caseId: null, caseName: "未挂大事项", case: null, colorKey: "", rows: [], primary: "", secondary: "" } as DailyGroupVM;

function mount(p: Partial<DailyGroupProps> = {}) {
  const props: DailyGroupProps = {
    group: g1,
    writable: true,
    focusId: null,
    busyIds: new Set<string>(),
    failed: new Map<string, string>(),
    onRetry: vi.fn(),
    onAdd: vi.fn(),
    onEditCase: vi.fn(),
    onDeleteGroup: vi.fn(),
    onEditRow: vi.fn(),
    onDeleteRow: vi.fn(),
    onMoveGroup: vi.fn(),
    onMoveRow: vi.fn(),
    onDropGroup: vi.fn(),
    onDropRow: vi.fn(),
    onMoveInto: vi.fn(),
    ...p,
  };
  const host = show(createElement(DailyGroup, props));
  return { host, props };
}

describe("DailyGroup 0.0.5 发布前：⋯菜单、忙碌态、重试", () => {
  it("行 ⋯ 菜单上移/下移", () => {
    const { host, props } = mount();
    click(q(host, 'li[data-record-id="d1"] button[data-role="more"]'));
    const up = q(host, 'li[data-record-id="d1"] .bcm2-menu button[data-role="move-up"]') as HTMLButtonElement;
    expect(up.disabled).toBe(true);
    click(q(host, 'li[data-record-id="d1"] .bcm2-menu button[data-role="move-down"]'));
    expect(props.onMoveRow).toHaveBeenCalledWith("d1", 1);
    expect(host.querySelector(".bcm2-menu")).toBeNull();
  });
  it("组 ⋯ 菜单；未挂组没有", () => {
    const { host, props } = mount({ canMoveUp: false });
    click(q(host, 'header.bcm2-daily-head button[data-role="more"]'));
    expect((q(host, 'header .bcm2-menu button[data-role="move-up"]') as HTMLButtonElement).disabled).toBe(true);
    click(q(host, 'header .bcm2-menu button[data-role="move-down"]'));
    expect(props.onMoveGroup).toHaveBeenCalledWith(1);
    cleanup();
    const u = mount({ group: gu });
    expect(u.host.querySelector('header button[data-role="more"]')).toBeNull();
  });
  it("只读：菜单项置灰", () => {
    const { host } = mount({ writable: false });
    click(q(host, 'li[data-record-id="d2"] button[data-role="more"]'));
    expect((q(host, 'li[data-record-id="d2"] .bcm2-menu button[data-role="move-up"]') as HTMLButtonElement).disabled).toBe(true);
  });
  it("忙碌态 saving；失败时重试在错误提示里", () => {
    const { host, props } = mount({ busyIds: new Set(["d1", "c1"]), failed: new Map([["d2", "写入失败"]]) });
    expect(q(host, "section.bcm2-daily-group").getAttribute("data-state")).toBe("saving");
    expect(q(host, 'li[data-record-id="d1"]').getAttribute("data-state")).toBe("saving");
    const f = q(host, 'li[data-record-id="d2"] .bcm2-failed');
    expect(f.textContent?.startsWith("写入失败")).toBe(true);
    click(q(f, "button.bcm2-retry"));
    expect(props.onRetry).toHaveBeenCalledWith("d2");
  });
});

describe("DailyGroup", () => {
  it("渲染组头与行内容", () => {
    const { host } = mount();
    expect(q(host, ".bcm2-daily-name").textContent).toBe("甲公司年审");
    expect(q(host, ".bcm2-count").textContent).toBe("2 条");
    const rows = all(host, "li.bcm2-daily-row");
    expect(rows.length).toBe(2);
    const r0 = rows[0] as HTMLElement;
    expect(q(r0, ".bcm2-daily-percent").textContent).toBe("20%");
    expect(q(r0, ".bcm2-daily-due").textContent).toBe("计划 2026-01-09");
    expect(q(r0, ".bcm2-daily-status").textContent).toBe("正常开展中");
    expect(r0.getAttribute("data-status")).toBe("active");
    const r1 = rows[1] as HTMLElement;
    expect(q(r1, ".bcm2-daily-no").textContent).toBe("3");
    expect(q(r1, ".bcm2-daily-feedback").textContent).toBe("反馈 2026-01-10");
    expect(q(r1, ".bcm2-daily-progress").textContent).toBe("等客户");
    expect(r1.querySelector(".bcm2-daily-percent")).toBeNull();
  });

  it("未挂大事项组", () => {
    const { host } = mount({ group: gu });
    expect(q(host, ".bcm2-daily-group").getAttribute("data-unlinked")).toBe("true");
    expect(host.querySelector(".bcm2-daily-head .bcm2-drag")).toBeNull();
    expect(host.querySelector(".bcm2-daily-add")).toBeNull();
    expect(host.querySelector(".bcm2-edit")).toBeNull();
    expect(q(host, ".bcm2-daily-empty").textContent).toBe("暂无日常");
    expect(host.querySelector(".bcm2-daily-head .bcm2-delete")).not.toBeNull();
  });

  it("键盘排序", () => {
    const { host, props } = mount();
    key(q(host, ".bcm2-daily-head .bcm2-drag"), "ArrowDown");
    expect(props.onMoveGroup).toHaveBeenCalledWith(1);
    const rowDrags = all(host, "li.bcm2-daily-row .bcm2-drag");
    key(rowDrags[1] as HTMLElement, "ArrowUp");
    expect(props.onMoveRow).toHaveBeenCalledWith("d2", -1);
  });

  it("点击回调", () => {
    const { host, props } = mount();
    click(q(host, ".bcm2-daily-head .bcm2-edit"));
    expect(props.onEditCase).toHaveBeenCalled();
    click(q(host, ".bcm2-daily-head .bcm2-delete"));
    expect(props.onDeleteGroup).toHaveBeenCalled();
    const rows = all(host, "li.bcm2-daily-row");
    click(q(rows[0] as HTMLElement, ".bcm2-delete"));
    expect(props.onDeleteRow).toHaveBeenCalledWith(d1);
    click(q(host, ".bcm2-daily-add"));
    expect(props.onAdd).toHaveBeenCalled();
  });

  it("只读时禁用写操作", () => {
    const { host } = mount({ writable: false });
    for (const el of all(host, "button.bcm2-drag")) {
      expect((el as HTMLButtonElement).disabled).toBe(true);
    }
    for (const el of all(host, ".bcm2-delete")) {
      expect((el as HTMLButtonElement).disabled).toBe(true);
    }
    for (const el of all(host, ".bcm2-edit")) {
      expect((el as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("失败行重试", () => {
    const { host, props } = mount({ failed: new Map([["d2", "写入冲突"]]) });
    const rows = all(host, "li.bcm2-daily-row");
    const r1 = rows[1] as HTMLElement;
    expect(r1.getAttribute("data-state")).toBe("failed");
    click(q(r1, ".bcm2-retry"));
    expect(props.onRetry).toHaveBeenCalledWith("d2");
  });

  it("聚焦行", () => {
    const { host } = mount({ focusId: "d1" });
    const rows = all(host, "li.bcm2-daily-row");
    expect((rows[0] as HTMLElement).getAttribute("data-focus")).toBe("true");
  });
});
