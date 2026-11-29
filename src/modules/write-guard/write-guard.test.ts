import { describe, expect, it } from "vitest";
import { checkWrite, OLD_PLUGIN_ID, type GuardContext } from "./contract";
const NOW = Date.parse("2026-01-05T15:00:00.000Z");
const base: GuardContext = { source: "sandbox", vaultName: "Example", deviceId: "dev-a", designatedDeviceId: null, lease: null,
  enabledPlugins: [], heartbeat: null, nowMs: NOW };
const code = (c: Partial<GuardContext>) => { const r = checkWrite({ ...base, ...c }); return r.ok ? "ok" : r.code; };
describe("四道保险（数据层部分）", () => {
  it("沙盒 + Example + 无他人租约 → 可写", () => expect(code({})).toBe("ok"));
  it("沙盒不受旧插件启用/心跳影响（两套文件互不相干）", () =>
    expect(code({ enabledPlugins: [OLD_PLUGIN_ID], heartbeat: { at: "2026-01-05T14:59:00.000Z", version: "5.0.4" } })).toBe("ok"));
  it("正式数据：旧插件启用 → old_plugin_active", () => expect(code({ source: "official-ro", enabledPlugins: [OLD_PLUGIN_ID] })).toBe("old_plugin_active"));
  it("正式数据：3 分钟内旧插件心跳 → old_plugin_active", () =>
    expect(code({ source: "official-ro", heartbeat: { at: "2026-01-05T14:58:30.000Z", version: "5.0.4" } })).toBe("old_plugin_active"));
  it("正式只读：无旧插件也拒 → read_only_source", () =>
    expect(code({ source: "official-ro", heartbeat: { at: "2026-01-05T14:50:00.000Z", version: "5.0.4" } })).toBe("read_only_source"));
  it("同一设备的租约只适用于当前库", () => {
    const lease = { deviceId: "dev-a", vaultName: "客户自建库", expiresAt: NOW + 60_000 };
    expect(code({ source: "official-rw", vaultName: "客户自建库", lease })).toBe("ok");
    expect(code({ source: "official-rw", vaultName: "另一个库", lease })).toBe("not_writer");
  });
  it("别的设备持有未过期租约 → lease_conflict；过期则可写", () => {
    expect(code({ lease: { deviceId: "dev-b", vaultName: "Example", expiresAt: NOW + 60_000 } })).toBe("lease_conflict");
    expect(code({ lease: { deviceId: "dev-b", vaultName: "Example", expiresAt: NOW - 1 } })).toBe("ok");
  });
  it("指定了写入设备但不是本机 → not_writer", () => expect(code({ designatedDeviceId: "dev-b" })).toBe("not_writer"));
  it("正式可写 official-rw：无租约 → not_writer", () =>
    expect(code({ source: "official-rw", enabledPlugins: [] })).toBe("not_writer"));
  it("正式可写 official-rw：本机持有未过期租约且无旧插件 → 可写", () =>
    expect(code({ source: "official-rw", enabledPlugins: [], lease: { deviceId: "dev-a", vaultName: "Example", expiresAt: NOW + 60_000 } })).toBe("ok"));
  it("正式可写 official-rw：旧插件启用 → old_plugin_active", () =>
    expect(code({ source: "official-rw", enabledPlugins: [OLD_PLUGIN_ID], lease: { deviceId: "dev-a", vaultName: "Example", expiresAt: NOW + 60_000 } })).toBe("old_plugin_active"));
});

it("official-ro 下 enabledPlugins=null 按可能启用 → old_plugin_active", () => {
  expect(checkWrite({ ...base, source: "official-ro", enabledPlugins: null })).toEqual({ ok: false, code: "old_plugin_active" });
});
