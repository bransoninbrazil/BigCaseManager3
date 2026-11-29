// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, click, key, q, all, show } from "../shared/dom-test";
import { RoutineGroup } from "./RoutineGroup";
import type { RoutineGroupProps } from "./RoutineGroup";
import type { RoutineActVM, RoutineGroupVM } from "./routine-port";
afterEach(cleanup);
const a1 = { rowId: "r1#1", recordId: "r1", actId: "r1#1", title: "发周报", text: "", rule: { kind: "daily" }, ruleText: "每天", time: "09:00", zone: "Asia/Shanghai", tz: "Asia/Shanghai", startDay: "2026-01-01", nextDay: "2026-01-06", owners: ["负责人甲", "协助人乙"], helpers: [], ownerIds: [], helperIds: [], readOnly: false, primary: "工作", secondary: "例会", colorKey: "work", revision: 1 } as RoutineActVM;
const a2 = { ...a1, rowId: "r1#2", actId: "r1#2", title: "收周报", time: null, zone: null, tz: "system", nextDay: null, owners: [] } as RoutineActVM;
const g1 = { recordId: "r1", name: "乙公司周会", note: "备注甲", primary: "工作", secondary: "例会", colorKey: "work", actCount: 2, acts: [a1, a2], revision: 1 } as RoutineGroupVM;

function mount(p: Partial<RoutineGroupProps> = {}) {
  const props: RoutineGroupProps = {
    group: g1,
    writable: true,
    tz: "America/Sao_Paulo",
    zoneName: (z: string) => (z === "Asia/Shanghai" ? "中国" : z),
    busyIds: new Set<string>(),
    failed: new Map<string, string>(),
    focusActId: null,
    onRetry: vi.fn(),
    onAddAct: vi.fn(),
    onEditGroup: vi.fn(),
    onDeleteGroup: vi.fn(),
    onEditAct: vi.fn(),
    onDeleteAct: vi.fn(),
    onMoveGroup: vi.fn(),
    onMoveAct: vi.fn(),
    onDropGroup: vi.fn(),
    onDropAct: vi.fn(),
    ...p,
  };
  const host = show(createElement(RoutineGroup, props));
  return { host, props };
}

describe("RoutineGroup ⋯ 菜单", () => {
  it("动作与组的上移/下移", () => {
    const { host, props } = mount({ canMoveDown: false });
    click(q(host, 'li[data-act-id="r1#2"] button[data-role="more"]'));
    expect((q(host, 'li[data-act-id="r1#2"] .bcm2-menu button[data-role="move-down"]') as HTMLButtonElement).disabled).toBe(true);
    click(q(host, 'li[data-act-id="r1#2"] .bcm2-menu button[data-role="move-up"]'));
    expect(props.onMoveAct).toHaveBeenCalledWith("r1#2", -1);
    click(q(host, 'header.bcm2-routine-head button[data-role="more"]'));
    expect((q(host, 'header .bcm2-menu button[data-role="move-down"]') as HTMLButtonElement).disabled).toBe(true);
    click(q(host, 'header .bcm2-menu button[data-role="move-up"]'));
    expect(props.onMoveGroup).toHaveBeenCalledWith(-1);
  });
});

describe("RoutineGroup", () => {
  it("渲染组头与动作行", () => {
    const { host } = mount();
    expect(q(host, ".bcm2-routine-name").textContent).toBe("乙公司周会");
    expect(q(host, ".bcm2-routine-cat").textContent).toBe("工作·例会");
    expect(q(host, ".bcm2-count").textContent).toBe("2 个动作");
    expect(q(host, ".bcm2-routine-note").textContent).toBe("备注甲");
    expect(all(host, "li.bcm2-routine-act").length).toBe(2);
    const zones = all(host, ".bcm2-routine-zone");
    expect(zones.length).toBe(1);
    expect(zones[0]?.textContent).toBe("中国");
    const nexts = all(host, ".bcm2-routine-next").map((n) => n.textContent);
    expect(nexts).toEqual(["下次 2026-01-06", "无下次"]);
    const owners = all(host, ".bcm2-routine-owners");
    expect(owners.length).toBe(1);
    expect(owners[0]?.textContent).toBe("负责人甲、协助人乙");
  });

  it("空组显示暂无动作", () => {
    const { host } = mount({ group: { ...g1, actCount: 0, acts: [] } });
    expect(q(host, ".bcm2-routine-empty").textContent).toBe("暂无动作");
  });

  it("键盘排序组与动作", () => {
    const { host, props } = mount();
    key(all(host, ".bcm2-drag")[0] as HTMLElement, "ArrowDown");
    expect(props.onMoveGroup).toHaveBeenCalledWith(1);
    key(all(host, ".bcm2-drag")[2] as HTMLElement, "ArrowUp");
    expect(props.onMoveAct).toHaveBeenCalledWith("r1#2", -1);
  });

  it("编辑组、删除动作、新建动作", () => {
    const { host, props } = mount();
    click(q(host, ".bcm2-routine-head .bcm2-edit"));
    expect(props.onEditGroup).toHaveBeenCalled();
    click(all(host, "li.bcm2-routine-act")[0]?.querySelector(".bcm2-delete") as HTMLElement);
    expect(props.onDeleteAct).toHaveBeenCalledWith(a1);
    click(q(host, ".bcm2-routine-add"));
    expect(props.onAddAct).toHaveBeenCalled();
  });

  it("只读时按钮禁用", () => {
    const { host } = mount({ writable: false });
    const buttons = all(host, "button.bcm2-drag, .bcm2-edit, .bcm2-delete, .bcm2-routine-add");
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("失败状态与重试", () => {
    const { host, props } = mount({ failed: new Map([["r1#1", "写入冲突"]]) });
    const rows = all(host, "li.bcm2-routine-act");
    expect(rows[0]?.getAttribute("data-state")).toBe("failed");
    expect(q(rows[0] as HTMLElement, ".bcm2-failed").textContent).toContain("写入冲突");
    click(q(rows[0] as HTMLElement, ".bcm2-retry"));
    expect(props.onRetry).toHaveBeenCalledWith("r1#1");
  });

  it("聚焦动作", () => {
    const { host } = mount({ focusActId: "r1#2" });
    const rows = all(host, "li.bcm2-routine-act");
    expect(rows[1]?.getAttribute("data-focus")).toBe("true");
    expect(rows[0]?.hasAttribute("data-focus")).toBe(false);
  });
});
