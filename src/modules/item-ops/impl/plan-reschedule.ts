/** 审合时改（A）：以 08 残稿为起点。fromLocal 取 iso；Date.UTC 参数先收窄。 */
import type { Op } from "../../store/contract";
import type { Draft, Extras, PlanOutcome } from "./plan-shared";
import { fail, liveItem, clone, diffColumns } from "./plan-shared";

type RescheduleOp = Extract<Op, { kind: "item.reschedule" }>;

/** 在 YYYY-MM-DD 上加 n 个日历日（纯日历算术，不用 Intl）。 */
function addDays(day: string, n: number): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return day;
  const base = Date.UTC(y, m - 1, d);
  const next = new Date(base + n * 86400000);
  const yy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(next.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** 从存盘 ISO 里取设备时区的时刻（HH:mm），无时刻返回 null。 */
function timeOf(due: string, deviceTZ: string, clock: Draft["ctx"]["clock"]): string | null {
  if (!due.includes("T")) return null;
  const t = clock.formatLocal(due, deviceTZ, "time");
  return t === "" ? null : t;
}

export function planReschedule(draft: Draft, op: RescheduleOp): PlanOutcome {
  const to = op.to;
  if (to !== "today" && to !== "tomorrow" && to !== "dayAfter") fail("overdue_drop", "to");

  const doc = draft.pending();
  const { index, rec, item } = liveItem(doc, op.ref.recordId);

  const clock = draft.ctx.clock;
  const deviceTZ = clock.deviceTimeZone();
  const today = clock.formatLocal(clock.now().toISOString(), deviceTZ, "date");
  const offset = to === "today" ? 0 : to === "tomorrow" ? 1 : 2;
  const targetDay = addDays(today, offset);

  const oldDue = item.due;
  let newDue: string;
  if (oldDue === null || oldDue === "") {
    newDue = targetDay;
  } else {
    const time = timeOf(oldDue, deviceTZ, clock);
    if (time === null) {
      newDue = targetDay;
    } else {
      const local = clock.fromLocal(targetDay, time, deviceTZ);
      if (!local.ok) fail("parse_failed", "due");
      newDue = local.iso;
    }
  }

  if (newDue === oldDue) fail("unchanged", "to");

  const before = clone(rec);
  const after = clone(rec);
  after["计划完成时间"] = newDue;
  doc.records[index] = after;
  draft.touch("pending");

  const columns = diffColumns(before, after);
  const extras: Extras = {
    previous: { primary: item.primary, secondary: item.secondary, caseId: item.caseId, due: oldDue },
  };
  const batch = draft.batch({
    type: "update",
    recordId: op.ref.recordId,
    before: columns.before,
    after: columns.after,
    extra: { action: "reschedule" },
  });

  return { ok: true, batch, extras };
}
