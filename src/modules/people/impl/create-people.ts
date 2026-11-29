import type { People } from "../contract";
import type { Person } from "../../schema/contract";
import { isNonPersonName } from "./is-person";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function parseJson(text: string | null | undefined): unknown {
  if (typeof text !== "string" || text.trim() === "") return undefined;
  try { return JSON.parse(text) as unknown; } catch { return undefined; }
}
function stringList(v: unknown): string[] {
  if (typeof v === "string") return v.trim() === "" ? [] : [v.trim()];
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x === "string" && x.trim() !== "") out.push(x.trim());
  }
  return out;
}
function firstString(...vals: unknown[]): string | null {
  for (const v of vals) {
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}
function field(rec: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    if (rec[k] !== undefined) return rec[k];
  }
  return undefined;
}

function readPeople(text: string | null): Person[] {
  const data = parseJson(text);
  if (!isRecord(data) || !Array.isArray(data.people)) return [];
  const out: Person[] = [];
  for (const entry of data.people) {
    if (!isRecord(entry)) continue;
    const id = entry.id;
    const name = entry.name;
    if (typeof id !== "string" || typeof name !== "string") continue;
    const botId = firstString(entry.botId, entry.bot_id);
    out.push({
      id,
      name,
      aliases: stringList(entry.aliases),
      bot: entry.kind === "bot" || botId !== null,
      inactive: entry.active === false,
      pending: id.startsWith("pending:"),
      hasFeishuId: false,
      displayName: name,
    });
  }
  return out;
}

interface IdentityHit { feishuName: string; aliases: string[]; hasId: boolean }

/** 身份映射只取飞书名/别名/是否有飞书 id；敏感字段丢弃。 */
function readIdentity(text: string | null | undefined): Map<string, IdentityHit> {
  const map = new Map<string, IdentityHit>();
  const data = parseJson(text);
  if (data === undefined) return map;
  const rows: unknown[] = isRecord(data) && Array.isArray(data.records)
    ? data.records
    : isRecord(data) && Array.isArray(data.people) ? data.people : [];
  for (const raw of rows) {
    if (!isRecord(raw)) continue;
    const feishuName = firstString(field(raw, "未完表负责人选项", "feishu_label", "feishu_name", "飞书名"));
    const local = firstString(field(raw, "显示名", "name", "本地名"));
    const aliases = stringList(field(raw, "别名", "aliases"));
    const fid = firstString(field(raw, "飞书id", "feishu_id", "feishuId", "user_id", "open_id"));
    const hasId = fid !== null && !/^ou_|^on_|^email:|^tel:/.test("") && fid !== "";
    // 仍用 hasId=fid!==null，但不把 fid 存进结果
    const hit: IdentityHit = { feishuName: feishuName ?? local ?? "", aliases, hasId: fid !== null };
    if (hit.feishuName === "" && aliases.length === 0 && local === null) continue;
    const keys = [local, feishuName, ...aliases].filter((x): x is string => typeof x === "string" && x !== "");
    for (const k of keys) {
      if (!map.has(k) && !map.has(k.toLowerCase())) map.set(k, hit);
    }
  }
  return map;
}

interface LocalPerson { id: string; name?: string; aliases?: string[]; inactive?: boolean; removed?: boolean }

function readLocal(text: string | null | undefined): { people: LocalPerson[]; removed: Set<string> } {
  const data = parseJson(text);
  const removed = new Set<string>();
  const people: LocalPerson[] = [];
  if (!isRecord(data) || data.schema !== "bigcase-people-local/v1") return { people, removed };
  if (Array.isArray(data.removed)) {
    for (const id of data.removed) {
      if (typeof id === "string") removed.add(id);
    }
  }
  const list = data.people;
  if (!Array.isArray(list)) return { people, removed };
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const id = firstString(entry.person_id, entry.id);
    if (id === null) continue;
    if (entry.removed === true) { removed.add(id); continue; }
    people.push({
      id,
      name: typeof entry.name === "string" ? entry.name : undefined,
      aliases: Array.isArray(entry.aliases) ? stringList(entry.aliases) : undefined,
      inactive: entry.status === "inactive" || entry.inactive === true || entry.active === false,
    });
  }
  return { people, removed };
}

function mergeSeed(people: Person[], text: string | null | undefined): void {
  const data = parseJson(text);
  if (!isRecord(data) || !Array.isArray(data.bots)) return;
  for (const entry of data.bots) {
    if (!isRecord(entry)) continue;
    const botId = firstString(entry.botId, entry.bot_id, entry.飞书机器人id, entry.机器人id);
    if (botId === null) continue;
    const name = firstString(entry.name, entry.显示名) ?? botId;
    const aliases = stringList(entry.aliases ?? entry.别名);
    const exists = people.some((p) => p.id === botId || p.name === name);
    if (exists) continue;
    people.push({ id: botId, name, aliases, bot: true, inactive: false, hasFeishuId: false, displayName: name, pending: false });
  }
}

function applyIdentity(people: Person[], ident: Map<string, IdentityHit>): void {
  for (const p of people) {
    const hit = ident.get(p.name) ?? ident.get(p.id) ?? p.aliases.map((a) => ident.get(a)).find((x) => x !== undefined);
    if (hit === undefined) {
      p.hasFeishuId = p.hasFeishuId === true;
      p.displayName = p.hasFeishuId ? (p.displayName ?? p.name) : p.name;
      continue;
    }
    const extra = hit.aliases.filter((a) => a !== p.name && !p.aliases.includes(a));
    if (extra.length > 0) p.aliases = [...p.aliases, ...extra];
    p.hasFeishuId = hit.hasId;
    p.displayName = hit.hasId && hit.feishuName !== "" ? hit.feishuName : p.name;
  }
}

function applyLocal(base: Person[], local: { people: LocalPerson[]; removed: Set<string> }): Person[] {
  const out = base.filter((p) => !local.removed.has(p.id));
  for (const lp of local.people) {
    if (local.removed.has(lp.id)) continue;
    const existing = out.find((p) => p.id === lp.id);
    if (existing !== undefined) {
      if (lp.name !== undefined) existing.name = lp.name;
      if (lp.aliases !== undefined) existing.aliases = lp.aliases;
      if (lp.inactive !== undefined) existing.inactive = lp.inactive;
      existing.pending = lp.id.startsWith("pending:");
      if (!existing.hasFeishuId) existing.displayName = existing.name;
      continue;
    }
    const name = lp.name ?? lp.id;
    out.push({
      id: lp.id, name, aliases: lp.aliases ?? [], bot: false,
      inactive: lp.inactive === true, pending: lp.id.startsWith("pending:"),
      hasFeishuId: false, displayName: name,
    });
  }
  return out;
}

export type ResolveKind = "person" | "bot" | "unresolved" | "non_person";
export interface ResolveHit { kind: ResolveKind; person?: Person; display: string }

export interface PeopleEx extends People {
  missing: boolean;
  resolve(name: string): ResolveHit;
}

export function createPeople(peopleText: string | null, botsSeedText?: string | null, localText?: string | null, identityText?: string | null): PeopleEx {
  const missing = peopleText === null || peopleText.trim() === "";
  const ident = readIdentity(identityText);
  const local = readLocal(localText);
  let people = applyLocal(readPeople(peopleText), local);
  mergeSeed(people, botsSeedText);
  applyIdentity(people, ident);

  const find = (target: string): Person | null => {
    const t = target.trim();
    if (t === "") return null;
    for (const p of people) {
      if (p.name === t || p.displayName === t || p.aliases.includes(t) || p.id === t) return p;
    }
    const lower = t.toLowerCase();
    for (const p of people) {
      if (p.name.toLowerCase() === lower) return p;
      if ((p.displayName ?? "").toLowerCase() === lower) return p;
      if (p.aliases.some((a) => a.toLowerCase() === lower)) return p;
    }
    return null;
  };

  return {
    missing,
    read(): readonly Person[] { return people; },
    normalize(name: string): string | null {
      const p = find(name);
      if (p === null) return null;
      return p.hasFeishuId && p.displayName ? p.displayName : p.name;
    },
    resolve(name: string): ResolveHit {
      const raw = name.trim();
      if (raw === "") return { kind: "unresolved", display: raw };
      if (isNonPersonName(raw)) return { kind: "non_person", display: raw };
      const p = find(raw);
      if (p === null) return { kind: "unresolved", display: raw };
      const display = p.hasFeishuId && p.displayName ? p.displayName : p.name;
      return { kind: p.bot ? "bot" : "person", person: p, display };
    },
  };
}
