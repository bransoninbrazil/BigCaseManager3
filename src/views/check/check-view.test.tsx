// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApplyResult, CheckReport, Store } from "../../modules/store/contract";
import { cleanup, click, flush, q, show } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, renderWithServices } from "../shared/testing";
import { CheckView } from "./CheckView";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const REPORT: CheckReport = {
  issues: [{ code: "option_fix", message: "选项「甲公司」有 1 处待修", path: "99-System/x/tables/options.md" }],
  migration: "complete",
  unrecognized: [{ name: "旧写法丁", count: 2 }],
  repairCount: 1,
  canRepair: true,
  canUpgrade: false,
};

function mount(o: { report?: CheckReport; repair?: () => Promise<ApplyResult>; writable?: boolean } = {}) {
  const calls: { op: string; rev: number }[] = [];
  let inspected = 0;
  const bag = createFakeStoreBag(o.writable === false ? { source: { kind: "official-ro", root: "", writable: false, sandboxExists: false } } : {});
  const store: Store = {
    ...bag.store,
    inspectData: () => { inspected += 1; return o.report ?? REPORT; },
    repairData: async (rev) => { calls.push({ op: "repair", rev }); return o.repair ? o.repair() : { ok: true, revision: 2, changed: [] }; },
    upgradeData: async (rev) => { calls.push({ op: "upgrade", rev }); return { ok: true, revision: 2, changed: [] }; },
  };
  const h = show(renderWithServices(store, createFakeClock(), createElement(CheckView)));
  return { h, calls, inspected: () => inspected };
}
const bagRevision = createFakeStoreBag().store.query({ view: "options" }).revision;
const btn = (h: HTMLElement, role: string): HTMLButtonElement => q(h, `button[data-role="${role}"]`) as HTMLButtonElement;

describe("设置页「数据检查」", () => {
  it("未检查：只出说明，修复/升级置灰，不调 inspectData", () => {
    const m = mount();
    expect(q(m.h, "div.bcm2-check[data-view=check] > p.bcm2-placeholder").textContent).toBe("点「检查数据」生成报告（只读，不写文件）");
    expect(btn(m.h, "repair").disabled).toBe(true);
    expect(btn(m.h, "upgrade").disabled).toBe(true);
    expect(m.inspected()).toBe(0);
  });
  it("检查：报告摘要、迁移状态、问题文字（不露路径）、未识别人名", () => {
    const m = mount();
    click(btn(m.h, "inspect"));
    expect(q(m.h, ".bcm2-check-summary").textContent).toBe("1 个问题 · 1 个未识别人名 · 可修 1 处");
    expect(q(m.h, '.bcm2-check-migration[data-migration="complete"]').textContent).toBe("迁移已完成");
    expect(q(m.h, 'li.bcm2-check-issue[data-code="option_fix"]').textContent).toBe("选项「甲公司」有 1 处待修");
    expect(m.h.textContent).not.toContain("99-System");
    expect(q(m.h, 'li.bcm2-check-name[data-name="旧写法丁"]').textContent).toBe("旧写法丁2 处");
    expect(btn(m.h, "repair").disabled).toBe(false);
    expect(btn(m.h, "upgrade").disabled).toBe(true);
    expect(m.calls).toEqual([]);
  });
  it("修复须二次确认：取消不写；确认带当前 revision 调 repairData，提示已修复并重查", async () => {
    const m = mount();
    click(btn(m.h, "inspect"));
    click(btn(m.h, "repair"));
    expect(q(m.h, '.bcm2-confirm[data-kind="repair"]').textContent).toContain("修复数据？");
    click(q(m.h, '.bcm2-confirm button[data-role="cancel"]'));
    expect(m.calls).toEqual([]);
    click(btn(m.h, "repair"));
    click(q(m.h, '.bcm2-confirm button[data-role="ok"]'));
    await flush();
    expect(m.calls).toEqual([{ op: "repair", rev: bagRevision }]);
    expect(q(m.h, 'p.bcm2-check-msg[data-kind="ok"]').textContent).toBe("已修复");
    expect(m.inspected()).toBe(2);
  });
  it("升级：pending 且可写才可点；确认后调 upgradeData", async () => {
    const m = mount({ report: { ...REPORT, migration: "pending", canUpgrade: true, repairCount: 0 } });
    click(btn(m.h, "inspect"));
    expect(btn(m.h, "repair").disabled).toBe(true);
    click(btn(m.h, "upgrade"));
    expect(q(m.h, '.bcm2-confirm[data-kind="upgrade"]').textContent).toContain("已完成的不会重跑");
    click(q(m.h, '.bcm2-confirm button[data-role="ok"]'));
    await flush();
    expect(m.calls.map((c) => c.op)).toEqual(["upgrade"]);
  });
  it("修复失败：错误提示 data-kind=error", async () => {
    const m = mount({ repair: async () => ({ ok: false, error: { code: "lease_conflict" } }) });
    click(btn(m.h, "inspect"));
    click(btn(m.h, "repair"));
    click(q(m.h, '.bcm2-confirm button[data-role="ok"]'));
    await flush();
    expect(q(m.h, 'p.bcm2-check-msg[data-kind="error"]').textContent).toBe("lease_conflict");
  });
  it("不可写（非写入设备/正式数据）：只能检查，出只读说明；损坏只诊断", () => {
    const m = mount({ writable: false, report: { ...REPORT, migration: "damaged", canRepair: false, canUpgrade: false } });
    click(btn(m.h, "inspect"));
    expect(q(m.h, "p.bcm2-check-hint").textContent).toBe("本机不是写入设备或数据源只读：只能检查，不能修复或升级");
    expect(q(m.h, ".bcm2-check-migration").textContent).toBe("数据文件损坏，已保持只读");
    expect(btn(m.h, "repair").disabled).toBe(true);
    expect(btn(m.h, "upgrade").disabled).toBe(true);
  });
  it("手机宽 <640 能加载并检查", () => {
    vi.stubGlobal("matchMedia", (s: string) => ({ matches: s === "(max-width: 639px)" || s === "(hover: none)", media: s, addEventListener() {}, removeEventListener() {} }));
    const m = mount();
    click(btn(m.h, "inspect"));
    expect(q(m.h, ".bcm2-check-report")).toBeTruthy();
  });
});
