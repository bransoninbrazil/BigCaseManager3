import type { CaseRow } from "../../modules/store/contract";
import type { ExcelCol, ExcelDate, ExcelInput, ExcelPatch, ExcelRowVM } from "./excel-port";
import { checkAbbr } from "./excel-format";

export const NEW_ROW_ID = "__new";

export interface NewRowDraft {
  kind: ExcelInput["kind"];
  primary: string;
  secondary: string;
  caseId: string | null;
  short: string;
  work: string;
  target: string | null;
  rhythm: string;
  due: string | null;
  status: ExcelInput["status"];
  note: string;
  owners: string[];
  helpers: string[];
}

export const EMPTY_DRAFT: NewRowDraft = {
  kind: "未完事项",
  primary: "",
  secondary: "",
  caseId: null,
  short: "",
  work: "",
  target: null,
  rhythm: "",
  due: null,
  status: "未开始",
  note: "",
  owners: [],
  helpers: [],
};

export function isEmptyDraft(d: NewRowDraft): boolean {
  return (
    d.short.trim() === "" &&
    d.work.trim() === "" &&
    d.rhythm.trim() === "" &&
    d.note.trim() === "" &&
    d.primary.trim() === "" &&
    d.secondary.trim() === "" &&
    d.caseId === null &&
    d.target === null &&
    d.due === null &&
    d.owners.length === 0 &&
    d.helpers.length === 0
  );
}

export function applyPatch(d: NewRowDraft, patch: ExcelPatch, cases: readonly CaseRow[]): NewRowDraft {
  const next: NewRowDraft = { ...d };
  if ("kind" in patch && patch.kind !== undefined) next.kind = patch.kind;
  if ("primary" in patch && patch.primary !== undefined) next.primary = patch.primary;
  if ("secondary" in patch && patch.secondary !== undefined) next.secondary = patch.secondary;
  if ("caseId" in patch && patch.caseId !== undefined) next.caseId = patch.caseId;
  if ("short" in patch && patch.short !== undefined) next.short = patch.short;
  if ("work" in patch && patch.work !== undefined) next.work = patch.work;
  if ("target" in patch && patch.target !== undefined) next.target = patch.target;
  if ("rhythm" in patch && patch.rhythm !== undefined) next.rhythm = patch.rhythm ?? "";
  if ("due" in patch && patch.due !== undefined) next.due = patch.due;
  if ("status" in patch && patch.status !== undefined) next.status = patch.status;
  if ("note" in patch && patch.note !== undefined) next.note = patch.note;
  if ("owners" in patch && patch.owners !== undefined) next.owners = [...patch.owners];
  if ("helpers" in patch && patch.helpers !== undefined) next.helpers = [...patch.helpers];
  if ("caseId" in patch && patch.caseId !== undefined && patch.caseId !== null) {
    const found = cases.find((c) => c.caseId === patch.caseId);
    if (found) {
      next.primary = found.primary;
      next.secondary = found.secondary;
    }
  }
  return next;
}

export function missingOf(d: NewRowDraft): Partial<Record<ExcelCol, string>> {
  const missing: Partial<Record<ExcelCol, string>> = {};
  if (d.short.trim() === "" && d.work.trim() === "") {
    missing.work = "简称或具体工作至少填一项";
  }
  const abbrErr = checkAbbr(d.short);
  if (abbrErr !== null) {
    missing.short = abbrErr;
  }
  if (d.kind === "未完事项" && d.caseId === null) {
    missing.caseName = "未完事项须选所属事项";
  }
  if (d.kind === "临时追加" && d.owners.length === 0) {
    missing.owners = "临时追加须填负责人";
  }
  if (d.caseId === null && d.primary.trim() === "") {
    missing.primary = "请选一级";
  }
  if (d.rhythm.trim() === "" && d.due === null) {
    missing.due = "跟进节奏或计划完成至少填一项";
  }
  return missing;
}

export function draftInput(d: NewRowDraft): ExcelInput {
  return {
    kind: d.kind,
    short: d.short,
    work: d.work,
    caseId: d.caseId,
    primary: d.primary,
    secondary: d.secondary,
    owners: [...d.owners],
    helpers: [...d.helpers],
    due: d.due,
    target: d.target,
    rhythm: d.rhythm.trim() === "" ? null : d.rhythm,
    status: d.status,
    note: d.note,
    urgent: false,
  };
}

export function parseStored(v: string | null): ExcelDate | null {
  if (v === null || v === "") return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(v);
  if (!m) return null;
  const date = m[1];
  if (date === undefined) return null;
  const time = m[2] ?? null;
  return { date, time };
}

export function draftRow(d: NewRowDraft, cases: readonly CaseRow[]): ExcelRowVM {
  const found = d.caseId === null ? undefined : cases.find((c) => c.caseId === d.caseId);
  const caseName = found ? found.name : "";
  const colorKey = found ? found.colorKey : "";
  const target = parseStored(d.target);
  const due = parseStored(d.due);
  const cells: Record<ExcelCol, string> = {
    kind: d.kind,
    primary: d.primary,
    secondary: d.secondary,
    caseName,
    short: d.short,
    work: d.work,
    target: d.target ?? "",
    rhythm: d.rhythm,
    due: d.due ?? "",
    status: d.status,
    note: d.note,
    owners: d.owners.join("、"),
    helpers: d.helpers.join("、"),
  };
  return {
    recordId: NEW_ROW_ID,
    kind: d.kind,
    primary: d.primary,
    secondary: d.secondary,
    caseId: d.caseId,
    caseName,
    short: d.short,
    work: d.work,
    abbrOnly: false,
    target,
    rhythm: d.rhythm,
    rhythmHint: null,
    due,
    status: d.status,
    note: d.note,
    owners: [...d.owners],
    helpers: [...d.helpers],
    ownerIds: [],
    helperIds: [],
    colorKey,
    cancelled: false,
    faded: false,
    revision: 0,
    cells,
  };
}
