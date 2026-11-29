/** 0.0.7 人员页投影：只读，不写文件。 */
import type { PeoplePageResult, PeopleRow, PeopleGroupRow } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseGroups(text: string | null): PeopleGroupRow[] {
  if (text === null) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed) || parsed.schema !== "bigcase-people-local/v1" || !Array.isArray(parsed.groups)) return [];
    const out: PeopleGroupRow[] = [];
    for (const raw of parsed.groups) {
      if (!isRecord(raw) || typeof raw.group_id !== "string" || typeof raw.name !== "string" || !Array.isArray(raw.members)) continue;
      const memberIds = raw.members.filter((m): m is string => typeof m === "string");
      out.push({ id: raw.group_id, name: raw.name, memberIds, active: raw.active !== false });
    }
    return out;
  } catch { return []; }
}

function logIdsOf(text: string | null): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (text === null) return map;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed) || !Array.isArray(parsed.people)) return map;
    for (const raw of parsed.people) {
      if (!isRecord(raw)) continue;
      const id = typeof raw.person_id === "string" ? raw.person_id : typeof raw.id === "string" ? raw.id : null;
      if (id === null) continue;
      const ids = Array.isArray(raw.log_ids) ? raw.log_ids.filter((x): x is string => typeof x === "string") : [];
      map.set(id, ids);
    }
  } catch { /* ignore */ }
  return map;
}

function pendingReceipts(text: string | null): Set<string> {
  const set = new Set<string>();
  if (text === null || text.trim() === "") return set;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      const v: unknown = JSON.parse(line);
      if (!isRecord(v) || typeof v.log_id !== "string") continue;
      const st = v.status;
      if (st !== "applied" && st !== "rejected") set.add(v.log_id);
    } catch { /* skip bad line */ }
  }
  return set;
}

export function buildPeoplePage(data: ParsedData, context: ProjectionContext): PeoplePageResult {
  const groups = parseGroups(data.peopleLocalText);
  const logIds = logIdsOf(data.peopleLocalText);
  const awaitingLogs = pendingReceipts(data.receiptsText);
  const membersOf = (id: string) => groups.filter((g) => g.memberIds.includes(id)).map((g) => g.id);

  const rows: PeopleRow[] = data.options.people.map((p) => {
    const logs = logIds.get(p.id) ?? [];
    const awaiting = logs.some((id) => awaitingLogs.has(id));
    return {
      id: p.id,
      name: p.name,
      aliases: [...p.aliases],
      displayName: p.hasFeishuId && p.displayName ? p.displayName : p.name,
      hasFeishuId: p.hasFeishuId === true,
      bot: p.bot,
      inactive: p.inactive,
      pending: p.id.startsWith("pending:") || p.pending === true,
      awaitingFeishu: awaiting,
      groups: membersOf(p.id),
    };
  });

  const recognized = new Set<string>();
  for (const p of data.options.people) {
    recognized.add(p.name);
    if (p.displayName) recognized.add(p.displayName);
    for (const a of p.aliases) recognized.add(a);
  }
  const countsMap = new Map<string, number>();
  for (const item of data.items) {
    if (item.archived) continue;
    for (const n of [...item.owners, ...item.helpers]) {
      const t = n.trim();
      if (t === "" || recognized.has(t)) continue;
      countsMap.set(t, (countsMap.get(t) ?? 0) + 1);
    }
  }
  const unrecognized = [...countsMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name < b.name ? -1 : 1);

  const awaiting = rows.filter((r) => r.awaitingFeishu).length;
  return {
    view: "people",
    missing: data.peopleMissing,
    rows,
    groups,
    unrecognized,
    counts: { people: rows.length, groups: groups.filter((g) => g.active).length, awaiting },
    options: data.options,
    revision: context.revision,
  };
}
