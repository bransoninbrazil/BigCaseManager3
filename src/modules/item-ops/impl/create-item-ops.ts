/** createItemOps：guard → repo.commit(锁内 planOperation) → ApplyResult。不碰文件，只经 Repo。 */
import type { ApplyResult, ErrorCode, Op, StoreWarning } from "../../store/contract";
import type { FileKey, Repo, Snapshot } from "../../repo/contract";
import type { TimezonePort } from "../../timezone/contract";
import type { IdPort, ItemOps } from "../contract";
import type { PlanOutcome } from "./plan-shared";
import { planOperation } from "./plan";

export interface ItemOpsDeps {
  repo: Repo; clock: TimezonePort; ids: IdPort;
  guard: () => { ok: true } | { ok: false; code: ErrorCode };
}

function revisionOf(snap: Snapshot): number {
  return snap.seq.pending ?? 0;
}

/** revision：本层只知道表 seq（pending），store 用自己的 revision 覆盖。 */
export function createItemOps(deps: ItemOpsDeps): ItemOps {
  return {
    async apply(op: Op): Promise<ApplyResult> {
      const g = deps.guard();
      if (!g.ok) {
        return g.code === "need_restore_status"
          ? { ok: false, error: { code: "io_failed" } }
          : { ok: false, error: { code: g.code } };
      }
      let outcome: PlanOutcome | null = null;
      const res = await deps.repo.commit(async (locked, resolvePurgedPath) => {
        const now = deps.clock.now();
        let purgedFile: string | undefined;
        if (op.kind === "trash.purge" || op.kind === "trash.purgeAll") {
          const path = await resolvePurgedPath(deps.clock.storageDay(now).replace(/-/g, ""));
          if (!path.ok) return path;
          purgedFile = path.value;
        }
        outcome = planOperation(op, locked, { clock: deps.clock, ids: deps.ids, now, purgedFile });
        if (!outcome.ok) return { ok: false, code: "io_failed" }; // 校验失败：不写，下面原样返回 outcome.error
        if (outcome.batch === null) return { ok: false, code: "io_failed" }; // 合法无写（同名复用）
        return { ok: true, value: outcome.batch };
      });
      const planned = outcome as PlanOutcome | null;
      if (planned !== null && !planned.ok) return { ok: false, error: planned.error };
      if (planned !== null && planned.ok && planned.batch === null) {
        return { ok: true, revision: -1, changed: [], ...planned.extras };
      }
      if (!res.ok) return { ok: false, error: { code: res.code } };
      if (planned === null || !planned.ok || planned.batch === null) return { ok: false, error: { code: "io_failed" } };
      const changed: FileKey[] = [...new Set<FileKey>([...planned.batch.entries.map((e) => e.key), "actions"])];
      const warnings: StoreWarning[] = (res.warnings ?? []).filter((w) => w.code === "journal_failed").map(() => ({ code: "journal_failed" as const }));
      return {
        ok: true, revision: revisionOf(res.value), changed, ...planned.extras,
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    },
  };
}
