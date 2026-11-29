// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LeaseState, Result, SourceState, Store } from "../modules/store/contract";
import { cleanup, click, flush, q, show } from "../views/shared/dom-test";
import { createFakeStore } from "../views/shared/testing";
import { LeaseBar } from "./LeaseBar";

afterEach(cleanup);
const SANDBOX: SourceState = { kind: "sandbox", root: "", writable: true, sandboxExists: true };
const READONLY: SourceState = { kind: "official-ro", root: "", writable: false, sandboxExists: true };

function mount(o: { source?: SourceState; lease?: LeaseState; claim?: () => Promise<Result<LeaseState>> } = {}) {
  let lease: LeaseState = o.lease ?? { writer: false, deviceId: null, expiresAt: null, vaultName: "Example" };
  const changed = vi.fn();
  const claims: number[] = [];
  const store: Store = {
    ...createFakeStore({ source: o.source ?? SANDBOX }),
    leaseState: () => lease,
    claimWriter: async () => {
      claims.push(1);
      const r = o.claim ? await o.claim() : { ok: true as const, value: { ...lease, writer: true, deviceId: "dev-甲" } };
      if (r.ok) lease = r.value;
      return r;
    },
  };
  const h = show(createElement(LeaseBar, { store, errorText: (e: { code: string }) => e.code, onChanged: changed }));
  return { h, changed, claims };
}

describe("只读条「设为写入设备」", () => {
  it("沙盒且本机不是写入设备：显示说明与按钮；点了接手成功后条消失并通知壳层", async () => {
    const m = mount();
    expect(q(m.h, '.bcm2-lease[data-state="none"] .bcm2-lease-text').textContent).toBe("本机还不是写入设备，只读");
    click(q(m.h, 'button[data-role="claim-writer"]'));
    await flush();
    expect(m.claims.length).toBe(1);
    expect(m.changed).toHaveBeenCalled();
    expect(m.h.querySelector(".bcm2-lease")).toBeNull();
  });
  it("他机持有租约：文案说明；接手失败给错误文字", async () => {
    const m = mount({ lease: { writer: false, deviceId: "dev-乙", expiresAt: 1, vaultName: "Example" }, claim: async () => ({ ok: false, error: { code: "lease_conflict" } }) });
    expect(q(m.h, ".bcm2-lease").getAttribute("data-state")).toBe("other-device");
    expect(q(m.h, ".bcm2-lease-text").textContent).toBe("另一台设备正在写入，本机只读");
    click(q(m.h, 'button[data-role="claim-writer"]'));
    await flush();
    expect(q(m.h, ".bcm2-lease-error").textContent).toBe("lease_conflict");
    expect(q(m.h, ".bcm2-lease")).toBeTruthy();
  });
  it("用户选择的库也可以设为写入设备", () => {
    const m = mount({ lease: { writer: false, deviceId: null, expiresAt: null, vaultName: "库副本" } });
    expect(q(m.h, ".bcm2-lease").getAttribute("data-state")).toBe("none");
    expect(m.h.querySelector('button[data-role="claim-writer"]')).not.toBeNull();
  });
  it("本机已是写入设备 / 正式数据源：不显示", () => {
    expect(mount({ lease: { writer: true, deviceId: "dev-甲", expiresAt: 1, vaultName: "Example" } }).h.querySelector(".bcm2-lease")).toBeNull();
    cleanup();
    expect(mount({ source: READONLY }).h.querySelector(".bcm2-lease")).toBeNull();
  });
});
