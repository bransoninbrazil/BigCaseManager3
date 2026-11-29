/** 从快照构建 Options（只读快照，不读 FilePort）。 */
import type { Case, Item, Person } from "../../schema/contract";
import type { Snapshot } from "../../repo/contract";
import type { CaseRow, Options } from "../contract";
import { parseItem, parseTable } from "../../schema/contract";
import { createCatalogStore } from "../../catalog-store/contract";
import { PRIORITY_COLOR_KEY, assignColorKeys, colorKeyOf, isPriorityCategory } from "../../catalog-store/contract";
import { createPeople } from "../../people/contract";

function isCase(value: Item | Case): value is Case {
  return "caseId" in value;
}

function collectCases(snap: Snapshot, revision: number, keys: Readonly<Record<string, string>>): readonly CaseRow[] {
  const text = snap.files.pending?.text ?? null;
  if (text === null) return [];
  const parsed = parseTable(text, "pending");
  if (!parsed.ok) return [];
  const out: CaseRow[] = [];
  for (const rec of parsed.value.records) {
    const item = parseItem(rec);
    if (!item.ok) continue;
    const value = item.value;
    if (!isCase(value)) continue;
    if (value.archived) continue;
    out.push({ ...value, revision, colorKey: colorKeyOf(keys, value.primary, value.secondary) });
  }
  return out;
}

function collectSecondaries(nodes: readonly { secondaries: readonly string[] }[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const node of nodes) {
    for (const sec of node.secondaries) {
      if (seen.has(sec)) continue;
      seen.add(sec);
      out.push(sec);
    }
  }
  return out;
}

function collectAbbrs(abbrs: readonly { name: string }[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const abbr of abbrs) {
    if (seen.has(abbr.name)) continue;
    seen.add(abbr.name);
    out.push(abbr.name);
  }
  return out;
}

export function buildOptions(snap: Snapshot, revision = 0): Options {
  const catalog = createCatalogStore(snap.files.categories?.text ?? null, snap.files.catalog?.text ?? null).read();
  const primaries = catalog.nodes.map((n) => n.primary);
  const people: readonly Person[] = createPeople(snap.files.people?.text ?? null, snap.files.botsSeed?.text ?? null, snap.files.peopleLocal?.text ?? null, snap.files.identity?.text ?? null).read();
  const pal = assignColorKeys(primaries);
  return {
    primaries,
    secondaries: collectSecondaries(catalog.nodes),
    cases: collectCases(snap, revision, pal),
    abbrs: collectAbbrs(catalog.abbrs),
    people,
    primaryColors: pal,
    priorityColorKey: catalog.nodes.some(node => node.secondaries.some(s => isPriorityCategory(node.primary, s))) ? PRIORITY_COLOR_KEY : "",
  };
}
