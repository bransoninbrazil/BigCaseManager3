import type { CaseRow } from "../../modules/store/contract";
import type { DailyRowVM, DailyStatus } from "./daily-port";

export const DAILY_STATUSES: readonly DailyStatus[] = [
  "未启动",
  "紧急进行中",
  "正常开展中",
  "延期",
  "已完成",
  "取消",
];

export interface DailyFormDraft {
  caseId: string;
  itemNumber: string | null;
  name: string;
  owners: readonly string[];
  helpers: readonly string[];
  ownerIds: readonly string[];
  helperIds: readonly string[];
  status: DailyStatus | null;
  due: string | null;
  feedbackAt: string | null;
  percent: number | null;
  progress: string | null;
  primary: string;
  secondary: string;
}

export function newDailyDraft(c: CaseRow | null, primary: string): DailyFormDraft {
  return {
    caseId: c?.caseId ?? "",
    itemNumber: null,
    name: "",
    owners: [],
    helpers: [],
    ownerIds: [],
    helperIds: [],
    status: "未启动",
    due: null,
    feedbackAt: null,
    percent: null,
    progress: null,
    primary: c?.primary || primary,
    secondary: c?.secondary ?? "",
  };
}

export function dailyDraftOf(row: DailyRowVM): DailyFormDraft {
  return {
    caseId: row.caseId ?? "",
    itemNumber: row.itemNumber,
    name: row.name,
    owners: row.owners,
    helpers: row.helpers,
    ownerIds: row.ownerIds,
    helperIds: row.helperIds,
    status: row.status,
    due: row.due,
    feedbackAt: row.feedbackAt,
    percent: row.percent,
    progress: row.progress,
    primary: row.primary,
    secondary: row.secondary,
  };
}

export function withCase(d: DailyFormDraft, c: CaseRow): DailyFormDraft {
  return {
    ...d,
    caseId: c.caseId,
    primary: c.primary || d.primary,
    secondary: c.secondary ?? d.secondary,
  };
}

function sameArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function dailyPatch(row: DailyRowVM, d: DailyFormDraft): Partial<DailyFormDraft> {
  const base = dailyDraftOf(row);
  const patch: Partial<DailyFormDraft> = {};
  if (d.caseId !== base.caseId) patch.caseId = d.caseId;
  if (d.itemNumber !== base.itemNumber) patch.itemNumber = d.itemNumber;
  if (d.name !== base.name) patch.name = d.name;
  if (!sameArray(d.ownerIds, base.ownerIds)) {
    patch.ownerIds = d.ownerIds;
    patch.owners = d.owners;
  }
  if (!sameArray(d.helperIds, base.helperIds)) {
    patch.helperIds = d.helperIds;
    patch.helpers = d.helpers;
  }
  if (d.status !== base.status) patch.status = d.status;
  if (d.due !== base.due) patch.due = d.due;
  if (d.feedbackAt !== base.feedbackAt) patch.feedbackAt = d.feedbackAt;
  if (d.percent !== base.percent) patch.percent = d.percent;
  if (d.progress !== base.progress) patch.progress = d.progress;
  if (d.primary !== base.primary) patch.primary = d.primary;
  if (d.secondary !== base.secondary) patch.secondary = d.secondary;
  return patch;
}

export function validateDaily(d: DailyFormDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (d.caseId === "") errors.caseId = "请选择大事项";
  if (d.name.trim() === "") errors.name = "请填写小事项";
  if (d.percent !== null) {
    if (!Number.isInteger(d.percent) || d.percent < 0 || d.percent > 100) {
      errors.percent = "完成% 须为 0–100 的整数";
    }
  }
  return errors;
}
