import type { PersonGroup } from "../../store/contract";

interface RawGroup {
  group_id?: unknown;
  name?: unknown;
  members?: unknown;
  active?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 从 people-local.json 文本解析 Options.peopleGroups；任何异常一律回空数组。 */
export function parsePeopleGroups(text: string | null): readonly PersonGroup[] {
  if (text === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!isRecord(parsed)) return [];
  if (parsed.schema !== "bigcase-people-local/v1") return [];
  const groups = parsed.groups;
  if (!Array.isArray(groups)) return [];
  const out: PersonGroup[] = [];
  for (const raw of groups as RawGroup[]) {
    if (!isRecord(raw)) continue;
    if (raw.active === false) continue;
    if (typeof raw.group_id !== "string") continue;
    if (typeof raw.name !== "string") continue;
    if (!Array.isArray(raw.members)) continue;
    const memberIds: string[] = [];
    for (const m of raw.members) {
      if (typeof m === "string") memberIds.push(m);
    }
    out.push({ id: raw.group_id, name: raw.name, memberIds });
  }
  return out;
}
