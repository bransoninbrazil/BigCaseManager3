/** repo 选择：official-rw 走正式可写根，并在 commit 前留撤销快照。 */
import { FILES, ROOTS } from "../../repo/contract";
import { leaseFromStatus, parsePluginStatus } from "../../device-lease/contract";
import type { GuardContext } from "../../write-guard/contract";
import { parseEnabledPlugins } from "../../write-guard/contract";
import type { ErrorCode, SourceKind, StoreError } from "../contract";
import type { FilePort } from "../../safe-write/contract";
import type { Repo } from "../../repo/contract";
import type { StoreRuntime } from "./source";
import { commitWithUndo } from "./undo-writes";

export function rawRepoOf(rt: StoreRuntime): Repo {
  if (rt.kind === "sandbox") return rt.sandboxRepo;
  if (rt.kind === "official-rw") return rt.officialRepo;
  return rt.readonlyRepo;
}

export function repoOf(rt: StoreRuntime): Repo {
  const raw = rawRepoOf(rt);
  return {
    load: () => raw.load(),
    commit: (build) => commitWithUndo(rt, raw, build),
    createSandbox: (options) => raw.createSandbox(options),
  };
}

export function rootOf(kind: SourceKind): string {
  return kind === "sandbox" ? ROOTS.sandbox : ROOTS.readonly;
}

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function parseHeartbeat(text: string | null): GuardContext["heartbeat"] {
  const rec = asRecord(parseJson(text));
  if (!rec) return null;
  const at = rec["heartbeat_at"];
  const version = rec["plugin_version"];
  if (typeof at !== "string" || typeof version !== "string") return null;
  return { at, version };
}

export function contextOf(rt: StoreRuntime, statusText = rt.snapshot?.files.pluginStatus?.text ?? null): GuardContext {
  return {
    source: rt.kind,
    vaultName: rt.deps.vaultName,
    deviceId: rt.deps.deviceId,
    designatedDeviceId: null,
    lease: leaseFromStatus(parsePluginStatus(statusText), rt.deps.vaultName),
    enabledPlugins: rt.enabledPlugins,
    heartbeat: rt.heartbeat,
    nowMs: rt.deps.clock.now().getTime(),
  };
}

async function readOptional(files: FilePort, path: string): Promise<string | null> {
  try { return await files.read(path); } catch { return null; }
}

export async function refreshPluginCache(rt: StoreRuntime): Promise<void> {
  rt.enabledPlugins = parseEnabledPlugins(await readOptional(rt.files, `${rt.deps.configDir ?? ".obsidian"}/community-plugins.json`));
  const fromSnap = rt.snapshot?.files.pluginStatus?.text ?? null;
  const text = fromSnap ?? await readOptional(rt.files, rootOf(rt.kind) + FILES.pluginStatus.relative);
  rt.heartbeat = parseHeartbeat(text);
}

export function asStoreError(code: ErrorCode): StoreError {
  if (code === "need_restore_status") return { code: "io_failed" };
  return { code };
}
