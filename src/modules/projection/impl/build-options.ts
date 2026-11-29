import type { Case, Person } from "../../schema/contract";
import type { Options, CaseRow } from "../../store/contract";
import type { Catalog } from "../../catalog-store/contract";
import { assignColorKeys, PRIORITY_COLOR_KEY, colorKeyOf, isPriorityCategory } from "../../catalog-store/contract";

export function buildOptions(
  catalog: Catalog,
  people: readonly Person[],
  cases: readonly Case[],
  fallback: Options,
  revision: number,
): Options {
  const primaries = catalog.nodes.map((n) => n.primary);
  const secondaries: string[] = [];
  const seen = new Set<string>();
  for (const n of catalog.nodes) {
    for (const s of n.secondaries) {
      if (!seen.has(s)) {
        seen.add(s);
        secondaries.push(s);
      }
    }
  }
  const pal = assignColorKeys(primaries.length > 0 ? primaries : fallback.primaries);
  const caseRows: CaseRow[] = cases
    .filter((c) => !c.archived)
    .map((c) => ({ ...c, revision, colorKey: colorKeyOf(pal, c.primary, c.secondary) }));
  const abbrs = catalog.abbrs.map((a) => a.name);
  return {
    primaries: primaries.length > 0 ? primaries : fallback.primaries,
    secondaries: secondaries.length > 0 ? secondaries : fallback.secondaries,
    cases: caseRows.length > 0 ? caseRows : fallback.cases,
    abbrs: abbrs.length > 0 ? abbrs : fallback.abbrs,
    people: people.length > 0 ? people : fallback.people,
    primaryColors: pal,
    priorityColorKey: catalog.nodes.some(node => node.secondaries.some(s => isPriorityCategory(node.primary, s))) ? PRIORITY_COLOR_KEY : "",
    peopleGroups: fallback.peopleGroups ?? [],
  };
}
