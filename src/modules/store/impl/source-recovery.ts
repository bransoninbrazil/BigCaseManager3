import { OFFICIAL_DIRS, ROOTS, SANDBOX_DIRS, toRepoCode } from "../../repo/contract";
import { checkWrite } from "../../write-guard/contract";
import type { Result } from "../contract";
import { asStoreError, contextOf, refreshPluginCache } from "./source-access";
import type { StoreRuntime } from "./source";

async function recoverBatchesForSource(rt: StoreRuntime, dirs: typeof SANDBOX_DIRS | typeof OFFICIAL_DIRS): Promise<boolean> {
  const result = await rt.recover(rt.files, dirs.manifestDir, dirs);
  if (result.skipped.length > 0) throw new Error("Unreadable pending batch manifest");
  if (rt.recoverFailed) rt.reason = undefined;
  rt.recoverFailed = false;
  return result.recovered.length > 0;
}

export async function recoverSandbox(rt: StoreRuntime): Promise<void> {
  try {
    await recoverBatchesForSource(rt, SANDBOX_DIRS);
  } catch {
    rt.recoverFailed = true;
    rt.reason = "io_failed";
  }
}

/** A reader must never roll back a live writer's batch. Recheck the lease under the same lock used by commits. */
export async function recoverOfficial(rt: StoreRuntime, claiming: boolean): Promise<Result<boolean>> {
  const check = (statusText: string | null) => {
    const guard = checkWrite(contextOf(rt, statusText));
    return !guard.ok && !(claiming && guard.code === "not_writer") ? guard : null;
  };
  try {
    await refreshPluginCache(rt);
    const denied = check(rt.snapshot?.files.pluginStatus?.text ?? null);
    if (denied) return { ok: false, error: asStoreError(denied.code) };
    return await rt.officialSw.transaction(ROOTS.readonly, async () => {
      const current = await rt.officialRepo.load();
      if (!current.ok) throw current;
      await refreshPluginCache(rt);
      const denied = check(current.value.files.pluginStatus?.text ?? null);
      if (denied) return { ok: false, error: asStoreError(denied.code) };
      const restored = await recoverBatchesForSource(rt, OFFICIAL_DIRS);
      return { ok: true, value: restored };
    });
  } catch (err) {
    rt.recoverFailed = true;
    rt.reason = toRepoCode(err);
    return { ok: false, error: asStoreError(rt.reason) };
  }
}
