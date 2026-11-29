/** 按 op.kind 分派到各计划函数；内部失败（PlanFailure）在此转成 PlanOutcome。纯 Snapshot → Batch。 */
import type { Op } from "../../store/contract";
import type { Snapshot } from "../../repo/contract";
import type { PlanCtx, PlanOutcome } from "./plan-shared";
import { Draft, PlanFailure, asCase, parseJsonObject } from "./plan-shared";
import { planArchive, planComplete, planCompleteStage, planCreate, planDelete, planMove, planPostpone, planSetWhole, planUnarchive, planUncomplete, planUpdate } from "./plan-items";
import { planCaseCreate, planCaseDelete, planCaseReorder, planCaseUpdate, planSecondaryCreate, planSecondaryDelete, planSecondaryRename, planTrashPurge, planTrashPurgeAll, planTrashRestore } from "./plan-cases";
import { planAbbrCreate, planAbbrDelete, planAbbrRename } from "./plan-abbr";
import { planReschedule } from "./plan-reschedule";
import { planDayCheck, planDaySkip, planDayUndo } from "./plan-day";
import { planDailyPostpone } from "./plan-daily-postpone";
import { planCasePostpone } from "./plan-case-postpone";
import { planRoutineCreate, planRoutineUpdate, planRoutineDelete, planRoutineReorder } from "./plan-routine-group";
import { planRoutineActCreate, planRoutineActUpdate, planRoutineActDelete, planRoutineActReorder } from "./plan-routine-act";
import { planDailyCreate, planDailyUpdate, planDailyDelete, planDailyReorder, planDailyMove, planDailyGroupReorder } from "./plan-daily-crud";
import { planDailyGroupDelete } from "./plan-daily-group-delete";
import { isPageTrashKind, planTrashRestorePage } from "./plan-trash-pages";
import { planExcelImport } from "./plan-excel-import";
import { planPeopleCreate, planPeopleUpdate, planPeopleDelete, planPeopleRestore, planGroupCreate, planGroupUpdate, planGroupDelete, planScanDiff } from "./plan-people";

/** 例行表（routine）里是否有该 record_id；用于拒例行改组。 */
function isRoutineRecord(d: Draft, recordId: string): boolean {
  const text = d.raw("routine");
  if (text === null) return false;
  const doc = parseJsonObject(text);
  if (doc === null || !Array.isArray(doc["records"])) return false;
  return (doc["records"] as unknown[]).some((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["record_id"] === recordId);
}

function dispatch(d: Draft, op: Op): PlanOutcome {
  switch (op.kind) {
    case "item.create": return planCreate(d, op);
    case "item.update": return planUpdate(d, op);
    case "item.move":
      if (isRoutineRecord(d, op.ref.recordId)) return { ok: false, error: { code: "routine_regroup", field: "to" } };
      return planMove(d, op);
    case "item.complete": return planComplete(d, op);
    case "item.completeStage": return planCompleteStage(d, op);
    case "item.uncomplete": return planUncomplete(d, op);
    case "item.postpone": {
      const rec = d.pending().records.find((r) => r.record_id === op.ref.recordId);
      if (asCase(rec) !== null) return planCasePostpone(d, op);
      return planPostpone(d, op);
    }
    case "item.archive": return planArchive(d, op);
    case "item.unarchive": return planUnarchive(d, op);
    case "item.setWhole": return planSetWhole(d, op);
    case "item.delete": return planDelete(d, op);
    case "case.create": return planCaseCreate(d, op);
    case "case.update": return planCaseUpdate(d, op);
    case "case.delete": return planCaseDelete(d, op);
    case "case.reorder": return planCaseReorder(d, op);
    case "trash.restore": {
      const entry = d.trash().entries.find((e) => e["trashId"] === op.trashId);
      if (isPageTrashKind(entry?.["kind"])) return planTrashRestorePage(d, op);
      if (entry?.["kind"] === "person") return planPeopleRestore(d, op);
      return planTrashRestore(d, op);
    }
    case "trash.purge": return planTrashPurge(d, op);
    case "trash.purgeAll": return planTrashPurgeAll(d, op);
    case "catalog.secondary.create": return planSecondaryCreate(d, op);
    case "catalog.secondary.rename": return planSecondaryRename(d, op);
    case "catalog.secondary.delete": return planSecondaryDelete(d, op);
    case "catalog.abbr.create": return planAbbrCreate(d, op);
    case "catalog.abbr.rename": return planAbbrRename(d, op);
    case "catalog.abbr.delete": return planAbbrDelete(d, op);
    case "item.reschedule":
      if (op.move !== undefined && isRoutineRecord(d, op.ref.recordId)) return { ok: false, error: { code: "routine_regroup", field: "to" } };
      return planReschedule(d, op);
    case "day.check": return planDayCheck(d, op);
    case "day.skip": return planDaySkip(d, op);
    case "day.undo": return planDayUndo(d, op);
    case "daily.postpone": return planDailyPostpone(d, op);
    case "routine.create": return planRoutineCreate(d, op);
    case "routine.update": return planRoutineUpdate(d, op);
    case "routine.delete": return planRoutineDelete(d, op);
    case "routine.reorder": return planRoutineReorder(d, op);
    case "routine.actCreate": return planRoutineActCreate(d, op);
    case "routine.actUpdate": return planRoutineActUpdate(d, op);
    case "routine.actDelete": return planRoutineActDelete(d, op);
    case "routine.actReorder": return planRoutineActReorder(d, op);
    case "daily.create": return planDailyCreate(d, op);
    case "daily.update": return planDailyUpdate(d, op);
    case "daily.delete": return planDailyDelete(d, op);
    case "daily.reorder": return planDailyReorder(d, op);
    case "daily.move": return planDailyMove(d, op);
    case "daily.groupDelete": return planDailyGroupDelete(d, op);
    case "daily.groupReorder": return planDailyGroupReorder(d, op);
    case "excel.import": return planExcelImport(d, op);
    case "people.create": return planPeopleCreate(d, op);
    case "people.update": return planPeopleUpdate(d, op);
    case "people.delete": return planPeopleDelete(d, op);
    case "people.groupCreate": return planGroupCreate(d, op);
    case "people.groupUpdate": return planGroupUpdate(d, op);
    case "people.groupDelete": return planGroupDelete(d, op);
    case "people.scanDiff": return planScanDiff(d, op);
    default: return { ok: false, error: { code: "unsupported_op" } };
  }
}

export function planOperation(op: Op, locked: Snapshot, ctx: PlanCtx): PlanOutcome {
  try {
    return dispatch(new Draft(locked, ctx), op);
  } catch (thrown) {
    if (thrown instanceof PlanFailure) return { ok: false, error: thrown.error };
    throw thrown;
  }
}

/** 同一 Draft 上连续计划（排单一轮共用草稿）。 */
export function planOnDraft(draft: Draft, op: Op): PlanOutcome {
  try {
    return dispatch(draft, op);
  } catch (thrown) {
    if (thrown instanceof PlanFailure) return { ok: false, error: thrown.error };
    throw thrown;
  }
}
