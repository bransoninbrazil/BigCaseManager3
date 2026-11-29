/** 0.0.7：人员写入只改 people-local + 日志；删除进 trash kind=person 并归档到沙盒 _trash。 */
import type { Op } from "../../store/contract";
import type { Draft, PeopleLocalDoc, PeopleLocalPerson, PlanOutcome } from "./plan-shared";
import { fail, trashEntry } from "./plan-shared";
import { createPeople, isNonPersonName } from "../../people/contract";
import { parseItem, parseTable } from "../../schema/contract";
import { FILES } from "../../repo/contract";

type OpOf<K extends Op["kind"]> = Extract<Op, { kind: K }>;

function peopleApi(draft: Draft) {
  return createPeople(draft.raw("people"), draft.raw("botsSeed"), draft.raw("peopleLocal"), draft.raw("identity"));
}

function checkOptionalPeopleFile(draft: Draft): void {
  const text = draft.raw("people");
  if (text !== null && text.trim() === "") fail("parse_failed", "people");
}

function checkName(name: string): string {
  const n = name.trim();
  if (n === "") fail("validation_failed", "name");
  if (isNonPersonName(n)) fail("not_a_person", "name");
  return n;
}

function digest(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

function stampOf(draft: Draft): string {
  const iso = draft.ctx.clock.storageIso(draft.ctx.now);
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(iso);
  if (m === null) return "00000000-000000";
  return `${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}${m[6]}`;
}

function findLocal(doc: PeopleLocalDoc, id: string): PeopleLocalPerson | undefined {
  return doc.people.find((p) => p.person_id === id);
}

function upsertLocal(doc: PeopleLocalDoc, row: PeopleLocalPerson): void {
  const i = doc.people.findIndex((p) => p.person_id === row.person_id);
  if (i < 0) doc.people.push(row);
  else doc.people[i] = row;
}

function resolveId(draft: Draft, personId: string) {
  const hit = peopleApi(draft).read().find((p) => p.id === personId);
  if (hit === undefined) fail("people_missing");
  return hit;
}

function knownIds(draft: Draft): Set<string> {
  return new Set(peopleApi(draft).read().map((p) => p.id));
}

function checkMembers(draft: Draft, ids: readonly string[] | undefined): string[] {
  if (ids === undefined) return [];
  const known = knownIds(draft);
  const out: string[] = [];
  for (const id of ids) {
    if (!known.has(id)) fail("not_found", "memberIds");
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function peopleLog(draft: Draft, type: string, before: Record<string, unknown>, after: Record<string, unknown>, recordId?: string, appends?: Parameters<Draft["batch"]>[1]): PlanOutcome {
  const extra: Record<string, unknown> = { table: "people", sync: false };
  const batch = draft.batch({ type, recordId, before, after, extra }, appends);
  // 5.0.4 要 action_id；人员回执认 log_id。两者同值，写进行内。
  const line = batch.journal.line;
  try {
    const obj = JSON.parse(line.trim()) as Record<string, unknown>;
    if (typeof obj.action_id === "string" && obj.log_id === undefined) {
      obj.log_id = obj.action_id;
      batch.journal.line = `${JSON.stringify(obj)}\n`;
    }
    if (recordId !== undefined && typeof obj.action_id === "string") {
      const doc = draft.peopleLocal();
      const row = findLocal(doc, recordId);
      if (row !== undefined) {
        row.log_ids = [...(row.log_ids ?? []), obj.action_id];
        const entry = batch.entries.find((e) => e.key === "peopleLocal");
        if (entry !== undefined) entry.text = JSON.stringify(doc, null, 2);
      }
    }
  } catch { /* 保持原行 */ }
  return { ok: true, batch, extras: {} };
}

export function planPeopleCreate(draft: Draft, op: OpOf<"people.create">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const name = checkName(op.name);
  const aliases = (op.aliases ?? []).map((a) => a.trim()).filter((a) => a !== "");
  const existing = peopleApi(draft).resolve(name);
  if (existing.kind === "person" || existing.kind === "bot") fail("name_taken", "name");
  const id = `pending:${draft.ctx.ids.createId()}`;
  const doc = draft.peopleLocal();
  doc.removed = doc.removed.filter((x) => x !== id);
  upsertLocal(doc, { person_id: id, name, aliases, status: "active", log_ids: [] });
  draft.touch("peopleLocal");
  return peopleLog(draft, "add_person", {}, { person_id: id, name, aliases }, id);
}

export function planPeopleUpdate(draft: Draft, op: OpOf<"people.update">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const person = resolveId(draft, op.personId);
  if (op.name === undefined && op.aliases === undefined && op.inactive === undefined) fail("unchanged");
  const name = op.name !== undefined ? checkName(op.name) : person.name;
  if (op.name !== undefined && name !== person.name) {
    const clash = peopleApi(draft).resolve(name);
    if ((clash.kind === "person" || clash.kind === "bot") && clash.person?.id !== person.id) fail("name_taken", "name");
  }
  const aliases = op.aliases !== undefined ? op.aliases.map((a) => a.trim()).filter((a) => a !== "") : [...person.aliases];
  const inactive = op.inactive !== undefined ? op.inactive : person.inactive;
  const doc = draft.peopleLocal();
  const prev = findLocal(doc, person.id);
  upsertLocal(doc, {
    person_id: person.id,
    name,
    aliases,
    status: inactive ? "inactive" : "active",
    log_ids: prev?.log_ids ?? [],
  });
  draft.touch("peopleLocal");
  const type = op.name !== undefined && op.name !== person.name ? "rename_person" : "update_person";
  return peopleLog(draft, type, { name: person.name, aliases: [...person.aliases], inactive: person.inactive }, { name, aliases, inactive }, person.id);
}

export function planPeopleDelete(draft: Draft, op: OpOf<"people.delete">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const person = resolveId(draft, op.personId);
  const doc = draft.peopleLocal();
  if (!doc.removed.includes(person.id)) doc.removed.push(person.id);
  doc.people = doc.people.filter((p) => p.person_id !== person.id);
  doc.groups = doc.groups.map((g) => ({ ...g, members: g.members.filter((m) => m !== person.id) }));
  draft.touch("peopleLocal");
  const entry = trashEntry(draft, {
    kind: "person",
    type: "person",
    records: { [person.id]: { id: person.id, name: person.name, aliases: [...person.aliases], bot: person.bot, inactive: person.inactive, pending: person.pending === true } },
  });
  draft.trash().entries.push(entry);
  draft.touch("trash");
  const snapshot = JSON.stringify({ person, deletedAt: entry["deletedAt"] }, null, 2);
  const manifest = JSON.stringify({ files: [{ name: "person.json", hash: digest(snapshot) }] }, null, 2);
  const appends = [{ target: "people_archive" as const, stamp: stampOf(draft), files: [
    { name: "person.json", text: snapshot },
    { name: "manifest.json", text: manifest },
  ] }];
  return peopleLog(draft, "remove_person", { person_id: person.id, name: person.name }, {}, person.id, appends);
}

export function planPeopleRestore(draft: Draft, op: OpOf<"trash.restore">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const trash = draft.trash();
  const at = trash.entries.findIndex((e) => e["trashId"] === op.trashId);
  const entry = trash.entries[at];
  if (entry === undefined || entry["kind"] !== "person") fail("not_found", "trashId");
  const records = (typeof entry["records"] === "object" && entry["records"] !== null ? entry["records"] : {}) as Record<string, Record<string, unknown>>;
  const first = Object.values(records)[0];
  if (first === undefined || typeof first["id"] !== "string") fail("not_found", "records");
  const id = first["id"];
  const name = typeof first["name"] === "string" ? first["name"] : id;
  const aliases = Array.isArray(first["aliases"]) ? first["aliases"].filter((x): x is string => typeof x === "string") : [];
  const inactive = first["inactive"] === true;
  const doc = draft.peopleLocal();
  doc.removed = doc.removed.filter((x) => x !== id);
  upsertLocal(doc, { person_id: id, name, aliases, status: inactive ? "inactive" : "active", log_ids: [] });
  trash.entries.splice(at, 1);
  draft.touch("peopleLocal");
  draft.touch("trash");
  return peopleLog(draft, "restore_person", {}, { person_id: id, name }, id);
}

export function planGroupCreate(draft: Draft, op: OpOf<"people.groupCreate">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const name = op.name.trim();
  if (name === "") fail("validation_failed", "name");
  const doc = draft.peopleLocal();
  if (doc.groups.some((g) => g.name === name && g.active)) fail("name_taken", "name");
  const id = `grp_${draft.ctx.ids.createId()}`;
  doc.groups.push({ group_id: id, name, members: checkMembers(draft, op.memberIds), active: true });
  draft.touch("peopleLocal");
  return peopleLog(draft, "add_group", {}, { group_id: id, name, members: op.memberIds ?? [] }, id);
}

export function planGroupUpdate(draft: Draft, op: OpOf<"people.groupUpdate">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const doc = draft.peopleLocal();
  const g = doc.groups.find((x) => x.group_id === op.groupId);
  if (g === undefined) fail("not_found", "groupId");
  if (op.name === undefined && op.memberIds === undefined && op.active === undefined) fail("unchanged");
  const before = { name: g.name, members: [...g.members], active: g.active };
  if (op.name !== undefined) {
    const name = op.name.trim();
    if (name === "") fail("validation_failed", "name");
    if (doc.groups.some((x) => x.group_id !== g.group_id && x.name === name && x.active)) fail("name_taken", "name");
    g.name = name;
  }
  if (op.memberIds !== undefined) g.members = checkMembers(draft, op.memberIds);
  if (op.active !== undefined) g.active = op.active;
  draft.touch("peopleLocal");
  return peopleLog(draft, "update_group", before, { name: g.name, members: [...g.members], active: g.active }, g.group_id);
}

export function planGroupDelete(draft: Draft, op: OpOf<"people.groupDelete">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const doc = draft.peopleLocal();
  const i = doc.groups.findIndex((x) => x.group_id === op.groupId);
  if (i < 0) fail("not_found", "groupId");
  const g = doc.groups[i]!;
  doc.groups.splice(i, 1);
  draft.touch("peopleLocal");
  return peopleLog(draft, "remove_group", { group_id: g.group_id, name: g.name }, {}, g.group_id);
}

function unrecognizedOf(draft: Draft): string[] {
  const api = peopleApi(draft);
  const recognized = new Set<string>();
  for (const p of api.read()) {
    recognized.add(p.name);
    if (p.displayName) recognized.add(p.displayName);
    for (const a of p.aliases) recognized.add(a);
  }
  const text = draft.raw("pending");
  if (text === null) return [];
  const table = parseTable(text, FILES.pending.relative);
  if (!table.ok) return [];
  const names = new Set<string>();
  for (const rec of table.value.records) {
    const parsed = parseItem(rec);
    if (!parsed.ok || !("recordId" in parsed.value) || parsed.value.archived) continue;
    for (const n of [...parsed.value.owners, ...parsed.value.helpers]) {
      const t = n.trim();
      if (t !== "" && !recognized.has(t) && !isNonPersonName(t)) names.add(t);
    }
  }
  return [...names].sort();
}

export function planScanDiff(draft: Draft, _op: OpOf<"people.scanDiff">): PlanOutcome {
  checkOptionalPeopleFile(draft);
  const current = unrecognizedOf(draft);
  const doc = draft.peopleLocal();
  const prev = doc.last_scan?.unrecognized ?? [];
  const same = prev.length === current.length && prev.every((n, i) => n === current[i]);
  if (same && doc.last_scan !== undefined) return { ok: true, batch: null, extras: {} };
  const added = current.filter((n) => !prev.includes(n));
  const gone = prev.filter((n) => !current.includes(n));
  doc.last_scan = { names: peopleApi(draft).read().map((p) => p.name), unrecognized: current, ts: draft.ctx.clock.storageIso(draft.ctx.now) };
  draft.touch("peopleLocal");
  return peopleLog(draft, "scan_diff", { unrecognized: prev }, { unrecognized: current, added, gone });
}
