import type { CheckWrite, GuardContext } from "../contract";
import { HEARTBEAT_WINDOW_MS, OLD_PLUGIN_IDS } from "../constants";

function isOldPluginActive(ctx: GuardContext): boolean {
  if (ctx.enabledPlugins === null) return true;
  if (OLD_PLUGIN_IDS.some((id) => ctx.enabledPlugins?.includes(id))) return true;
  if (ctx.heartbeat === null) return false;
  const at = Date.parse(ctx.heartbeat.at);
  if (Number.isNaN(at)) return false;
  return ctx.nowMs - at <= HEARTBEAT_WINDOW_MS;
}

export const checkWrite: CheckWrite = (ctx) => {
  if (ctx.lease !== null && ctx.lease.vaultName !== ctx.vaultName) return { ok: false, code: "not_writer" };
  if (ctx.designatedDeviceId !== null && ctx.designatedDeviceId !== "" && ctx.designatedDeviceId !== ctx.deviceId) {
    return { ok: false, code: "not_writer" };
  }
  if (ctx.lease !== null && ctx.lease.deviceId !== ctx.deviceId && ctx.lease.expiresAt > ctx.nowMs) {
    return { ok: false, code: "lease_conflict" };
  }
  if (ctx.source === "official-ro") {
    if (isOldPluginActive(ctx)) return { ok: false, code: "old_plugin_active" };
    return { ok: false, code: "read_only_source" };
  }
  if (ctx.source === "official-rw") {
    if (ctx.enabledPlugins === null || OLD_PLUGIN_IDS.some((id) => ctx.enabledPlugins?.includes(id))) {
      return { ok: false, code: "old_plugin_active" };
    }
    if (ctx.lease === null || ctx.lease.deviceId !== ctx.deviceId || ctx.lease.expiresAt <= ctx.nowMs) {
      return { ok: false, code: "not_writer" };
    }
    return { ok: true };
  }
  return { ok: true };
};
