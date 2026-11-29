import type { ParseResult, RoutineAct, RoutineGroup } from "../contract";
import type { CycleRule, DiskCycle } from "../../recurrence/contract";
import { fromDiskCycle, ruleFromLegacyKind } from "../../recurrence/contract";

type Raw = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** 审合时改（A）：磁盘一级/二级标签是数组（如 ["工作"]），不只是字符串。 */
function firstText(value: unknown): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : "";
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === "string" && entry.trim() !== "") return entry.trim();
    }
  }
  return "";
}

/** 审合时改（A）：person_ids 是 { owners, helpers } 对象，不是数组。 */
function personIdsOf(value: unknown): { ownerIds: readonly string[]; helperIds: readonly string[] } {
  if (!isRecord(value)) return { ownerIds: [], helperIds: [] };
  return { ownerIds: asStringArray(value["owners"]), helperIds: asStringArray(value["helpers"]) };
}

function asStringArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry === "string") out.push(entry);
  }
  return out;
}

function resolveRule(cycle: unknown, kind: string): CycleRule | null {
  if (isRecord(cycle)) {
    const rule = fromDiskCycle(cycle as DiskCycle);
    if (rule) return rule;
  }
  return ruleFromLegacyKind(kind);
}

function parseAct(raw: Raw): RoutineAct | null {
  const kind = asString(raw.kind) ?? "";
  const rule = resolveRule(raw.cycle, kind);
  if (!rule) return null;

  const id = asString(raw.id) ?? "";
  const text = asString(raw.text) ?? "";
  const time = asString(raw.time);
  const startDay = asString(raw.start) ?? "";
  const action = asString(raw.action) ?? "";
  const owners = asStringArray(raw.owners);
  const helpers = asStringArray(raw.helpers);
  const ids = personIdsOf(raw.person_ids);
  const tz = asString(raw.tz) ?? "";

  return {
    id,
    text,
    kind,
    time,
    startDay,
    action,
    owners,
    helpers,
    ownerIds: ids.ownerIds,
    helperIds: ids.helperIds,
    tz,
    rule,
  };
}

/** 解析例行表：字段「例行规则」的值本身即动作数组。 */
export function parseRoutine(raw: Raw): ParseResult<RoutineGroup> {
  const actsRaw = raw["例行规则"];
  if (!Array.isArray(actsRaw)) {
    return { ok: false, code: "parse_failed", path: "例行规则" };
  }

  const acts: RoutineAct[] = [];
  for (const entry of actsRaw) {
    if (!isRecord(entry)) continue;
    const act = parseAct(entry);
    if (act) acts.push(act);
  }

  const group: RoutineGroup = {
    recordId: asString(raw.record_id) ?? "",
    name: asString(raw["事项"]) ?? "",
    note: asString(raw["事项说明"]),
    primary: firstText(raw["一级标签"]),
    secondary: firstText(raw["二级标签"]),
    owners: asStringArray(raw["负责人"]),
    helpers: asStringArray(raw["协助人"]),
    acts,
  };

  return { ok: true, value: group };
}
