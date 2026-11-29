import type { ExcelCol, ExcelPatch, ExcelRowVM } from "./excel-port";
import {
  checkAbbr,
  checkDate,
  checkTime,
  dueInput,
  formatExcelDate,
  targetInput,
} from "./excel-format";
import { KIND_OPTIONS, STATUS_OPTIONS } from "./excel-columns";

export type CellCommit = { ok: true; patch: ExcelPatch } | { ok: false; message: string };

export const CASE_LOCKED_TEXT = "请到大事项修改";

export function cellText(row: ExcelRowVM, col: ExcelCol): string {
  switch (col) {
    case "target":
      return formatExcelDate(row.target);
    case "due":
      return formatExcelDate(row.due);
    case "owners":
      return row.owners.join("、");
    case "helpers":
      return row.helpers.join("、");
    case "kind":
      return row.kind;
    case "primary":
      return row.primary;
    case "secondary":
      return row.secondary;
    case "caseName":
      return row.caseName;
    case "short":
      return row.short;
    case "work":
      return row.work;
    case "rhythm":
      return row.rhythm;
    case "status":
      return row.status;
    case "note":
      return row.note;
  }
}

export function rhythmHintOf(row: ExcelRowVM): string | null {
  return row.rhythm.trim() === "" ? row.rhythmHint : null;
}

export function labelsLocked(row: ExcelRowVM, col: ExcelCol): boolean {
  return (col === "primary" || col === "secondary") && row.caseId !== null;
}

export function commitCell(
  col: Exclude<ExcelCol, "due" | "owners" | "helpers">,
  value: string,
): CellCommit {
  switch (col) {
    case "kind": {
      const kind = KIND_OPTIONS.find((k) => k === value);
      if (kind === undefined) {
        return { ok: false, message: "取值无效" };
      }
      return { ok: true, patch: { kind } };
    }
    case "status": {
      const status = STATUS_OPTIONS.find((s) => s === value);
      if (status === undefined) {
        return { ok: false, message: "取值无效" };
      }
      return { ok: true, patch: { status } };
    }
    case "short": {
      const err = checkAbbr(value);
      if (err !== null) {
        return { ok: false, message: err };
      }
      return { ok: true, patch: { short: value } };
    }
    case "target": {
      const err = checkDate(value);
      if (err !== null) {
        return { ok: false, message: err };
      }
      return { ok: true, patch: { target: targetInput(value) } };
    }
    case "rhythm":
      return { ok: true, patch: { rhythm: value.trim() === "" ? null : value } };
    case "caseName":
      return { ok: true, patch: { caseId: value === "" ? null : value } };
    case "primary":
      return { ok: true, patch: { primary: value } };
    case "secondary":
      return { ok: true, patch: { secondary: value } };
    case "work":
      return { ok: true, patch: { work: value } };
    case "note":
      return { ok: true, patch: { note: value } };
  }
}

export function commitDue(date: string, time: string): CellCommit {
  const dateErr = checkDate(date);
  if (dateErr !== null) {
    return { ok: false, message: dateErr };
  }
  const timeErr = checkTime(time);
  if (timeErr !== null) {
    return { ok: false, message: timeErr };
  }
  if (time.trim() !== "" && date.trim() === "") {
    return { ok: false, message: "先填日期" };
  }
  return { ok: true, patch: { due: dueInput(date, time) } };
}

export function commitPeople(col: "owners" | "helpers", names: readonly string[]): CellCommit {
  if (col === "owners") {
    return { ok: true, patch: { owners: [...names] } };
  }
  return { ok: true, patch: { helpers: [...names] } };
}
