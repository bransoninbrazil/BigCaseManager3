import type { ErrorCode } from "../store/contract";
import type { SourceKind } from "../schema/contract";
export interface GuardContext {
  source: SourceKind; vaultName: string; deviceId: string;
  designatedDeviceId: string | null; lease: { deviceId: string; vaultName: string; expiresAt: number } | null;
  enabledPlugins: readonly string[] | null;
  heartbeat: { at: string; version: string } | null;
  nowMs: number;
}
/** official-ro 一律拒；official-rw 需本机持有未过期租约，旧插件/心跳仍阻止正式根写；沙盒不受旧插件影响。CAS 在 repo 锁内。 */
export type CheckWrite = (ctx: GuardContext) => { ok: true } | { ok: false; code: ErrorCode };
export { checkWrite } from "./impl/check-write";
/** 旧插件 id（community-plugins.json 里出现即视为启用）。 */
export { OLD_PLUGIN_ID, OLD_PLUGIN_IDS, INTERNAL_EDITION_ID, HEARTBEAT_WINDOW_MS } from "./constants";
export { parseEnabledPlugins } from "./impl/enabled-plugins";
