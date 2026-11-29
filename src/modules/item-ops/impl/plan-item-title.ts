/** 0.0.6 事项标题拆合、abbrOnly 侧车、日期格式校验。供 plan-items 使用。 */
import type { Item } from "../../schema/contract";
import type { ItemInput } from "../../store/contract";
import { createPeople, isNonPersonName } from "../../people/contract";
import type { Draft } from "./plan-shared";
import { asCase, checkLabels, fail, findIndex, liveCase } from "./plan-shared";

type FollowNotice = { code: "follow_case" };

const SEPS = ["-", "－", "—"] as const;

export function hasAbbrSep(text: string): boolean {
  return SEPS.some((sep) => text.includes(sep));
}

export function titleOf(short: string, work: string): string {
  const s = short.trim();
  const w = work.trim();
  if (s !== "" && w !== "") return `${s}-${w}`;
  return s !== "" ? s : w;
}

/** 与 projection 拆标题同口径（第一个 - / － / —）。 */
export function splitTitle(title: string): { short: string; work: string } {
  let best = -1;
  let len = 0;
  for (const sep of SEPS) {
    const i = title.indexOf(sep);
    if (i >= 0 && (best < 0 || i < best)) { best = i; len = sep.length; }
  }
  return best < 0 ? { short: "", work: title.trim() } : { short: title.slice(0, best).trim(), work: title.slice(best + len).trim() };
}

export function partsOf(name: string, abbrOnly: boolean): { short: string; work: string } {
  if (abbrOnly) return { short: name, work: "" };
  return splitTitle(name);
}

export function isAbbrOnly(draft: Draft, recordId: string): boolean {
  return draft.excelLocal().abbrOnly[recordId] === true;
}

export function writeAbbrOnly(draft: Draft, recordId: string, on: boolean): void {
  const doc = draft.excelLocal();
  const was = doc.abbrOnly[recordId] === true;
  if (on) {
    if (was) return;
    doc.abbrOnly[recordId] = true;
    draft.touch("excelLocal");
    return;
  }
  if (!was) return;
  delete doc.abbrOnly[recordId];
  draft.touch("excelLocal");
}

export function markIfAbbrOnly(draft: Draft, recordId: string, short: string, work: string): void {
  writeAbbrOnly(draft, recordId, short.trim() !== "" && work.trim() === "");
}

export function itemSnapshot(item: Item, abbrOnly: boolean): ItemInput & { recordId: string } {
  const parts = partsOf(item.name, abbrOnly);
  return {
    recordId: item.recordId,
    kind: item.kind,
    short: parts.short,
    work: parts.work,
    caseId: item.caseId,
    primary: item.primary,
    secondary: item.secondary,
    owners: [...item.owners],
    helpers: [...item.helpers],
    due: item.due,
    target: item.target,
    rhythm: item.rhythm,
    status: item.status,
    note: item.note,
    urgent: item.urgent,
  };
}

export function assertAbbr(short: string): void {
  if (hasAbbrSep(short)) fail("invalid_abbr", "short");
}

export function assertWhen(value: string | null, field: "due" | "target"): void {
  if (value === null) return;
  const s = value.trim();
  if (s === "") fail("invalid_time", field);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return;
  fail("invalid_time", field);
}

export function botNamesOf(draft: Draft): ReadonlySet<string> {
  const people = createPeople(draft.raw("people"), draft.raw("botsSeed"), draft.raw("peopleLocal"), draft.raw("identity")).read();
  const set = new Set<string>();
  for (const person of people) {
    if (!person.bot) continue;
    set.add(person.id);
    set.add(person.name);
    for (const alias of person.aliases) set.add(alias);
  }
  return set;
}

export function isBotOwners(owners: readonly string[], bots: ReadonlySet<string>): boolean {
  if (owners.length === 0) return false;
  return owners.every((name) => bots.has(name));
}

/** 整条校验（合并后）。返回生效的一级/二级与 follow_case 提示。顺序：abbr → short/work → case → owner → due_required → 时间格式 → 标签。 */
export function validate(draft: Draft, input: ItemInput, strictCase: boolean): { primary: string; secondary: string; caseNumber: string | null; notices: FollowNotice[] } {
  assertAbbr(input.short);
  if (input.short.trim() === "" && input.work.trim() === "") fail("validation_failed", "work");
  for (const n of input.owners) if (isNonPersonName(n)) fail("not_a_person", "owners");
  for (const n of input.helpers) if (isNonPersonName(n)) fail("not_a_person", "helpers");
  if (input.kind === "未完事项" && input.caseId === null) fail("case_required", "caseId");
  if (input.kind === "临时追加" && input.owners.length === 0) fail("owner_required", "owners");
  if ((input.rhythm ?? "").trim() === "" && input.due === null) fail("due_required", "due");
  assertWhen(input.due, "due");
  assertWhen(input.target, "target");
  if (input.caseId !== null) {
    // 新挂/改挂的大事项必须现存未归档；未改挂时沿用原大事项（即使已归档）
    const kase = strictCase ? liveCase(draft.pending(), input.caseId).kase : asCase(draft.pending().records[findIndex(draft.pending(), input.caseId)]);
    if (kase !== null) {
      const differs = kase.primary !== input.primary || kase.secondary !== input.secondary;
      return { primary: kase.primary, secondary: kase.secondary, caseNumber: kase.number, notices: differs ? [{ code: "follow_case" }] : [] };
    }
    fail("not_found", "caseId");
  }
  checkLabels(draft, input.primary, input.secondary);
  return { primary: input.primary, secondary: input.secondary, caseNumber: null, notices: [] };
}
