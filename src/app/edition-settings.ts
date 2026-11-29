import type { DataAdapter } from "obsidian";
import { INTERNAL_EDITION_ID, mapSourceKind, parseEnabledPlugins } from "../modules/store/contract";
import type { Bcm2Settings } from "./deps";

type Vault = { configDir: string; adapter: Pick<DataAdapter, "exists" | "read"> };

export class LegacyEditionActive extends Error {
  constructor() {
    super("请在社区插件设置中停用旧版 BigCaseManager3，再重新启用社区版。");
  }
}

/** Both editions share the vault's records. Recheck before writes if the legacy build is installed. */
export async function ensureEditionWritable({ configDir, adapter }: Vault): Promise<void> {
  if (!await adapter.exists(configDir + "/plugins/" + INTERNAL_EDITION_ID)) return;
  const enabled = parseEnabledPlugins(await adapter.read(configDir + "/community-plugins.json"));
  if (!enabled || enabled.includes(INTERNAL_EDITION_ID)) throw new LegacyEditionActive();
}

/** Reuse local device identity when moving from an internal build in the same vault. */
export async function loadEditionSettings(
  current: Bcm2Settings | null,
  vault: Vault,
): Promise<Bcm2Settings> {
  const { configDir, adapter } = vault;
  await ensureEditionWritable(vault);
  const path = configDir + "/plugins/" + INTERNAL_EDITION_ID + "/data.json";
  if (current || !await adapter.exists(path)) return current ?? {};
  const data: unknown = JSON.parse(await adapter.read(path));
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("无法读取旧版 BigCaseManager3 的设备设置。");
  }
  const settings: Bcm2Settings = {};
  if ("deviceId" in data && typeof data.deviceId === "string" && /^[\w-]+$/.test(data.deviceId)) {
    settings.deviceId = data.deviceId;
  }
  if ("mine" in data && Array.isArray(data.mine)) {
    settings.mine = data.mine.filter((name): name is string => typeof name === "string");
  }
  if ("source" in data && typeof data.source === "string") settings.source = mapSourceKind(data.source);
  return settings;
}
