import type { Store, StoreDeps } from "../contract";
import { toRepoCode } from "../../repo/contract";
import { bindStore, bootRuntime, newRuntime } from "./source";
import { applyInspectGate } from "./inspect-gate";
import { attachBackground } from "./background";

async function attachOps(rt: ReturnType<typeof newRuntime>, deps: StoreDeps): Promise<void> {
  if (!deps.loadOps) return;
  try { rt.ops = await deps.loadOps(); } catch { /* 方法将返回 ops_unavailable */ }
}

/** 读失败或意外抛出也返回可用 Store（source().reason 记录转码）。 */
export async function createStore(deps: StoreDeps): Promise<Store> {
  try {
    const rt = await bootRuntime(deps);
    await attachOps(rt, deps);
    applyInspectGate(rt);
    return attachBackground(bindStore(rt) as Store, rt);
  } catch (thrown) {
    const rt = newRuntime(deps, toRepoCode(thrown));
    await attachOps(rt, deps);
    applyInspectGate(rt);
    return attachBackground(bindStore(rt) as Store, rt);
  }
}
