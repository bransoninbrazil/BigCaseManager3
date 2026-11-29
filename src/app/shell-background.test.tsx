// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { AppShell } from "./AppShell";
import { cleanup, flush, q, show } from "../views/shared/dom-test";
import { createFakeClock, createFakeStoreBag, emptyOptions } from "../views/shared/testing";
import { createRegistry } from "./registry";
import type { BackgroundTick, CheckReport, Store } from "../modules/store/contract";

afterEach(cleanup);

const REPORT: CheckReport = { issues: [], migration: "complete", unrecognized: [], repairCount: 2, canRepair: true, canUpgrade: false };
const TICK: BackgroundTick = {
  orders: { applied: 0, failed: 0, gap: [{ source: "mobile", seq: 4 }], misfiled: 0, stopped: true },
  queue: { flushed: 0 },
  archived: { moved: 0 },
  dayChanged: false,
};
const QUIET: BackgroundTick = { ...TICK, orders: { applied: 3, failed: 0, gap: [], misfiled: 0, stopped: false } };

function mount(o: { last?: BackgroundTick | null } = {}) {
  const ticks: number[] = [];
  let inspected = 0;
  let last: BackgroundTick | null = o.last ?? null;
  const bag = createFakeStoreBag({
    source: { kind: "sandbox", root: "", writable: true, sandboxExists: true },
    queryCatalog: () => ({ view: "catalog", rows: [], options: emptyOptions(), revision: 0 }),
  });
  const store: Store = {
    ...bag.store,
    leaseState: () => ({ writer: true, deviceId: "dev-甲", expiresAt: 1, vaultName: "示例库" }),
    tickBackground: async () => { ticks.push(1); return { ok: true, value: TICK }; },
    lastBackgroundResult: () => last,
    inspectData: () => { inspected += 1; return REPORT; },
  };
  const h = show(createElement(AppShell, { store, clock: createFakeClock({ tz: "America/Sao_Paulo" }), registry: createRegistry() }));
  return { h, ticks, inspected: () => inspected, emit: bag.emit, setLast: (t: BackgroundTick | null) => { last = t; } };
}
const notices = (h: HTMLElement): string[] => Array.from(h.querySelectorAll(".bcm2-notice")).map((n) => `${n.getAttribute("data-kind")}:${n.firstChild?.textContent ?? ""}`);

describe("壳层后台提示（0.0.8 r2：首轮由数据层跑）", () => {
  it("界面不再自己 tickBackground；挂载时用 lastBackgroundResult() 报问题（无路径）", async () => {
    const m = mount({ last: TICK });
    await flush();
    await flush();
    expect(m.ticks.length).toBe(0);
    expect(notices(m.h)).toEqual(["error:排单缺号，该来源已暂停：来源 mobile 缺第 4 号"]);
  });
  it("background 事件带 result：报问题；同一句不重复；只有正常落表时不提示", async () => {
    const m = mount();
    await flush();
    expect(notices(m.h)).toEqual([]);
    await act(async () => m.emit({ reason: "background", result: QUIET }));
    expect(notices(m.h)).toEqual([]);
    await act(async () => m.emit({ reason: "background", result: TICK }));
    await act(async () => m.emit({ reason: "background", result: { ...TICK } }));
    expect(notices(m.h)).toEqual(["error:排单缺号，该来源已暂停：来源 mobile 缺第 4 号"]);
  });
  it("background 事件没带 result：改读 lastBackgroundResult()；其它事件不看后台结果", async () => {
    const m = mount();
    await flush();
    m.setLast(TICK);
    await act(async () => m.emit({ reason: "apply" }));
    expect(notices(m.h)).toEqual([]);
    await act(async () => m.emit({ reason: "background" }));
    expect(notices(m.h)).toEqual(["error:排单缺号，该来源已暂停：来源 mobile 缺第 4 号"]);
  });
  it("「重新读取」只提示「发现 N 处需要修」，不自动写；启动时不查", async () => {
    const m = mount();
    await flush();
    expect(m.inspected()).toBe(0);
    await act(async () => { q(m.h, "button.bcm2-reload").click(); });
    await flush();
    expect(m.inspected()).toBe(1);
    expect(notices(m.h)).toEqual(["notice:发现 2 处需要修"]);
  });
  it("本机已是写入设备：不出只读条", async () => {
    const m = mount();
    await flush();
    expect(m.h.querySelector(".bcm2-lease")).toBeNull();
  });
});
