import type { ItemInput, ItemRow, Options } from "../../../modules/store/contract";
import { sameSet } from "../../shared/same-set";
import type { TimezonePort } from "../../../modules/timezone/contract";
import type { ErrorTextCode } from "../../shared/services";
import type { Status } from "../../../modules/store/contract";

export const STATUSES: readonly Status[] = ["未开始", "进行中", "延期", "完成"];

export interface Draft {
  primary: string;
  secondary: string;
  caseId: string;
  abbr: string;
  work: string;
  target: string;
  rhythm: string;
  dueDate: string;
  dueTime: string;
  status: Status;
  owners: string;
  helpers: string;
  note: string;
}

export function initialDraft(row: ItemRow | undefined, options: Options, clock: TimezonePort, tz: string): Draft {
  if (!row) {
    return {
      primary: options.primaries[0] ?? "",
      secondary: "",
      caseId: "",
      abbr: "",
      work: "",
      target: "",
      rhythm: "",
      dueDate: "",
      dueTime: "",
      status: "未开始",
      owners: "",
      helpers: "",
      note: "",
    };
  }
  const dueDate = row.due ? clock.formatLocal(row.due, tz, "date") : "";
  const dueTime = row.due ? clock.formatLocal(row.due, tz, "time") : "";
  return {
    primary: row.primary ?? "",
    secondary: row.secondary ?? "",
    caseId: row.caseId ?? "",
    abbr: row.short,
    work: row.work,
    target: row.target ?? "",
    rhythm: row.rhythm ?? "",
    dueDate,
    dueTime,
    status: row.status,
    owners: row.owners.join("、"),
    helpers: row.helpers.join("、"),
    note: row.note,
  };
}

export function splitNames(s: string): string[] {
  return s
    .split(/[、,，\s]+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
}

export function fieldOf(err: { code: ErrorTextCode; field?: string }): string | null {
  if (err.field) return err.field;
  switch (err.code) {
    case "case_required":
      return "case";
    case "owner_required":
      return "owners";
    case "due_required":
      return "due";
    case "invalid_secondary":
      return "secondary";
    case "invalid_primary":
      return "primary";
    default:
      return null;
  }
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** 同一时刻视为未改：空/空相同，否则按时间戳比较 */
export function sameInstant(a: string | null, b: string | null): boolean {
  const x = a ?? "";
  const y = b ?? "";
  if (x === "" && y === "") return true;
  if (x === "" || y === "") return false;
  const tx = Date.parse(x);
  const ty = Date.parse(y);
  if (Number.isNaN(tx) || Number.isNaN(ty)) return x === y;
  return tx === ty;
}

export function diffPatch(row: ItemRow, input: ItemInput): Partial<ItemInput> {
  const patch: Partial<ItemInput> = {};
  if (input.kind !== row.kind) patch.kind = input.kind;
  if (input.short !== row.short) patch.short = input.short;
  if (input.work !== row.work) patch.work = input.work;
  if (input.caseId !== (row.caseId ?? null)) patch.caseId = input.caseId;
  if (input.primary !== (row.primary ?? "")) patch.primary = input.primary;
  if (input.secondary !== (row.secondary ?? "")) patch.secondary = input.secondary;
  if (!sameSet(input.owners, row.owners)) patch.owners = input.owners;
  if (!sameList(input.helpers, row.helpers)) patch.helpers = input.helpers;
  if (!sameInstant(input.due, row.due ?? null)) patch.due = input.due;
  if (input.target !== (row.target ?? null)) patch.target = input.target;
  if (input.rhythm !== (row.rhythm ?? null)) patch.rhythm = input.rhythm;
  if (input.status !== row.status) patch.status = input.status;
  if (input.note !== row.note) patch.note = input.note;
  if (input.urgent !== row.urgent) patch.urgent = input.urgent;
  return patch;
}
