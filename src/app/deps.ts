import type { App } from "obsidian";
import { createStore, loadXlsx, loadOps } from "../modules/store/contract";
import type { Store, StoreDeps, SourceKindInput } from "../modules/store/contract";
import { mapSourceKind } from "../modules/store/contract";
import { createTimezone } from "../modules/timezone/contract";
import type { TimezonePort } from "../modules/timezone/contract";
import type { FilePort } from "../modules/safe-write/contract";
import { createVaultWatchPort, type VaultEventsLike } from "./vault-watch-port";
import { ensureEditionWritable } from "./edition-settings";

export interface Bcm2Settings {
  source?: SourceKindInput;
  deviceId?: string;
  mine?: string[];
}

interface AdapterLike {
  list(path: string): Promise<{ files: string[]; folders: string[] }>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  rename?(from: string, to: string): Promise<void>;
  remove?(path: string): Promise<void>;
  exists?(path: string): Promise<boolean>;
  stat?(path: string): Promise<{ type?: string; mtime?: number; mtimeMs?: number } | null>;
}

export function wrapAdapter(adapter: AdapterLike, vaultName?: string, beforeWrite?: () => Promise<void>): FilePort {
  const port: FilePort = {
    transactionLockScope: vaultName,
    async list(folder) {
      try {
        const res = await adapter.list(folder);
        return [...res.files, ...res.folders];
      } catch (err) {
        if ((err as { code?: string })?.code === "ENOENT" ||
          (adapter.exists && !await adapter.exists(folder))) return [];
        throw err;
      }
    },
    read: (p) => adapter.read(p),
    async write(path, data) {
      await beforeWrite?.();
      await adapter.write(path, data);
    },
    async mkdir(folder) {
      await beforeWrite?.();
      if (adapter.exists && await adapter.exists(folder) && (await adapter.stat?.(folder))?.type === "folder") return;
      const segments = folder.split("/").filter(Boolean);
      let dir = "";
      for (const segment of segments) {
        dir = dir ? `${dir}/${segment}` : segment;
        if (adapter.exists && await adapter.exists(dir)) {
          if ((await adapter.stat?.(dir))?.type === "file") throw new Error(`Expected folder: ${dir}`);
          continue;
        }
        try {
          await adapter.mkdir(dir);
        } catch (err) {
          // A concurrent caller may have created this directory.
          if (adapter.stat && (await adapter.stat(dir))?.type === "folder") continue;
          if (!adapter.stat && (err as { code?: string })?.code === "EEXIST") continue;
          throw err;
        }
      }
    },
  };
  if (adapter.rename) {
    port.rename = async (from, to) => {
      await beforeWrite?.();
      await adapter.rename!(from, to);
    };
  }
  if (adapter.remove) {
    port.remove = async (path) => {
      await beforeWrite?.();
      await adapter.remove!(path);
    };
  }
  if (adapter.stat) {
    port.stat = async (p) => {
      const s = await adapter.stat!(p);
      if (s === null) throw new Error(`File not found: ${p}`);
      const mtimeMs = typeof s.mtimeMs === "number" ? s.mtimeMs : typeof s.mtime === "number" ? s.mtime : 0;
      return { mtimeMs };
    };
  }
  return port;
}

export interface AppDeps {
  store: Store;
  clock: TimezonePort;
  deviceId: string;
  settings: Bcm2Settings;
}

export interface CreateAppDepsArgs {
  app: App;
  settings: Bcm2Settings;
}

function genDeviceId(): string {
  return `dev-${Math.random().toString(36).slice(2, 10)}`;
}

/** 基线 createStore / createTimezone 仍可能 throw not_implemented，由调用方 catch。 */
export async function createAppDeps({ app, settings }: CreateAppDepsArgs): Promise<AppDeps> {
  const vaultName = app.vault.getName();
  const clock = createTimezone();
  const files = wrapAdapter(app.vault.adapter as unknown as AdapterLike, vaultName, () => ensureEditionWritable(app.vault));
  const deviceId = settings.deviceId ?? genDeviceId();
  const mine = settings.mine ?? [];
  const initialSource = mapSourceKind(settings.source);
  const nextSettings: Bcm2Settings = { ...settings, deviceId, mine, source: initialSource };
  const deps: StoreDeps = {
    files, vaultName, configDir: app.vault.configDir, deviceId, clock, mine, initialSource,
    loadXlsx, loadOps,
    isMobile: Boolean((app as unknown as { isMobile?: boolean }).isMobile),
    // 0.0.8：外部改动监听（tables/ orders/ people*.json bots-seed.json，路径由数据层给）
    watchVault: createVaultWatchPort(app.vault as unknown as VaultEventsLike),
  };
  const store = await createStore(deps);
  return { store, clock, deviceId, settings: nextSettings };
}

export { genDeviceId };
