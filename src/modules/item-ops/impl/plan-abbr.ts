/** 审合时改（A）：拆文件满足B7。简称 catalog.abbr.* 计划函数（从 plan-cases.ts 原样挪出，行为不变）。 */
import type { Op } from "../../store/contract";
import type { Draft, PlanOutcome } from "./plan-shared";
import { asItem, checkNewName, fail, liveCase } from "./plan-shared";

type OpOf<K extends Op["kind"]> = Extract<Op, { kind: K }>;

export function planAbbrCreate(draft: Draft, op: OpOf<"catalog.abbr.create">): PlanOutcome {
  if (op.caseId !== null) liveCase(draft.pending(), op.caseId);
  const name = checkNewName(op.name);
  const doc = draft.json("catalog", () => ({ schema: "bigcase-catalog/v1", seq: 0, abbrs: [], hiddenAbbrs: [] }));
  const abbrs = Array.isArray(doc["abbrs"]) ? [...(doc["abbrs"] as { caseId: string | null; name: string }[])] : [];
  if (abbrs.some((a) => a.name === name && (a.caseId ?? null) === op.caseId)) fail("name_taken", "name");
  abbrs.push({ caseId: op.caseId, name });
  doc["abbrs"] = abbrs;
  if (!Array.isArray(doc["hiddenAbbrs"])) doc["hiddenAbbrs"] = [];
  draft.touch("catalog");
  return { ok: true, batch: draft.batch({ type: "catalog", before: {}, after: { kind: "abbr", caseId: op.caseId, name } }), extras: {} };
}

function abbrTitleOf(short: string, work: string): string {
  return short.trim() !== "" ? `${short.trim()}-${work.trim()}` : work.trim();
}

function abbrSplitTitle(title: string): { short: string; work: string } {
  let best = -1;
  let len = 0;
  for (const sep of ["-", "－", "—"]) {
    const i = title.indexOf(sep);
    if (i >= 0 && (best < 0 || i < best)) {
      best = i;
      len = sep.length;
    }
  }
  return best < 0
    ? { short: "", work: title.trim() }
    : { short: title.slice(0, best).trim(), work: title.slice(best + len).trim() };
}

export function planAbbrRename(draft: Draft, op: OpOf<"catalog.abbr.rename">): PlanOutcome {
  const to = checkNewName(op.to);
  if (to.includes("-") || to.includes("－") || to.includes("—")) {
    return fail("validation_failed", "name");
  }
  if (to === op.from) return fail("unchanged");
  const catalog = draft.json("catalog", () => ({}));
  const abbrs = Array.isArray(catalog["abbrs"]) ? (catalog["abbrs"] as { caseId: string | null; name: string }[]) : [];
  const target = op.caseId ?? null;
  let index = -1;
  for (let i = 0; i < abbrs.length; i += 1) {
    const entry = abbrs[i];
    if (entry !== undefined && entry.name === op.from && (entry.caseId ?? null) === target) {
      index = i;
      break;
    }
  }
  if (index < 0) return fail("not_found");
  for (let i = 0; i < abbrs.length; i += 1) {
    const entry = abbrs[i];
    if (i !== index && entry !== undefined && entry.name === to && (entry.caseId ?? null) === target) {
      return fail("name_taken", "name");
    }
  }
  const current = abbrs[index];
  if (current === undefined) return fail("not_found");
  abbrs[index] = { caseId: current.caseId ?? null, name: to };
  catalog["abbrs"] = abbrs;
  draft.touch("catalog");
  const affected: string[] = [];
  const records = draft.pending().records;
  for (const rec of records) {
    const item = asItem(rec);
    if (item === null) continue;
    if (item.archived) continue;
    if (item.status === "完成" || item.status === "取消") continue;
    const split = abbrSplitTitle(item.name);
    if (split.short !== op.from) continue;
    if (op.caseId !== null && item.caseId !== op.caseId) continue;
    rec["标题"] = abbrTitleOf(to, split.work);
    affected.push(item.recordId);
  }
  if (affected.length > 0) draft.touch("pending");
  affected.sort();
  return {
    ok: true,
    batch: draft.batch({ type: "catalog", before: {}, after: { kind: "abbr.rename", caseId: op.caseId, from: op.from, to } }),
    extras: { affected },
  };
}

export function planAbbrDelete(
  draft: Draft,
  op: { kind: "catalog.abbr.delete"; caseId: string | null; name: string },
): PlanOutcome {
  const catalog = draft.json("catalog", () => ({}));
  const abbrs = Array.isArray(catalog["abbrs"])
    ? (catalog["abbrs"] as { caseId: string | null; name: string }[])
    : [];
  const index = abbrs.findIndex((a) => a.caseId === op.caseId && a.name === op.name);
  if (index < 0) fail("not_found");
  const open = countOpen(draft, op.caseId, op.name);
  if (open > 0) fail("in_use", `a:${op.caseId ?? "*"}/${op.name}`);
  const hidden = Array.isArray(catalog["hiddenAbbrs"])
    ? (catalog["hiddenAbbrs"] as { caseId: string | null; name: string }[])
    : [];
  catalog["abbrs"] = abbrs.filter((_, i) => i !== index);
  catalog["hiddenAbbrs"] = [...hidden, { caseId: op.caseId, name: op.name }];
  draft.touch("catalog");
  return {
    ok: true,
    batch: draft.batch({
      type: "catalog",
      before: {},
      after: { kind: "abbr.delete", caseId: op.caseId, name: op.name },
    }),
    extras: {},
  };
}

function countOpen(draft: Draft, caseId: string | null, name: string): number {
  let open = 0;
  for (const rec of draft.pending().records) {
    const item = asItem(rec);
    if (item === null) continue;
    if (item.archived) continue;
    if (item.status === "完成" || item.status === "取消") continue;
    if (abbrSplitTitle(item.name).short !== name) continue;
    if (caseId !== null && item.caseId !== caseId) continue;
    open += 1;
  }
  return open;
}
