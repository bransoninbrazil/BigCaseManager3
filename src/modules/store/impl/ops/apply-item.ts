/** 锁内 apply：经 item-ops 发号与校验，提交成功后重建投影。 */
import type { ApplyResult, Op } from "../../contract";
import type { Repo, Snapshot } from "../../../repo/contract";
import { FILES } from "../../../repo/contract";
import { createItemOps } from "../../../item-ops/contract";
import { emit, eventSeq, rebuild, repoOf, type StoreRuntime } from "../source";

function defaultId(): string {
  return `rec${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export async function applyItemOp(rt: StoreRuntime, op: Op): Promise<ApplyResult> {
  const inner = repoOf(rt);
  let committed: Snapshot | null = null;
  const repo: Repo = {
    load: () => inner.load(),
    createSandbox: (options) => inner.createSandbox(options),
    commit: async (build) => {
      const res = await inner.commit(async (locked, resolvePurgedPath) => {
        const built = await build(locked, resolvePurgedPath);
        if (!built.ok) return built;
        const seen = rt.snapshot?.seq ?? {};
        return { ...built, value: { ...built.value, entries: built.value.entries.map((e) => ({
          ...e,
          expectSeq: FILES[e.key]?.sequenced === false ? e.expectSeq : (seen[e.key] ?? null),
        })) } };
      });
      if (res.ok) committed = res.value;
      return res;
    },
  };
  const ids = { createId: rt.deps.createId ?? defaultId };
  const result = await createItemOps({ repo, clock: rt.deps.clock, ids, guard: () => ({ ok: true }) }).apply(op);
  if (!result.ok) return result;
  const snap = committed as Snapshot | null;
  if (snap === null) return { ...result, revision: rt.revision };
  rt.revision += 1;
  rebuild(rt, snap);
  emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: result.changed, reason: "apply" });
  return { ...result, revision: rt.revision };
}
