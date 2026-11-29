import type { Item, ItemRow, StagesSpec, StagesResult } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import { caseMap, chainKey, cmpTime, resolveLabels, toItemRow } from "./build-flow";
import type { ParsedData } from "./build-projection";

interface ChainRow {
  item: Item;
  primary: string;
  secondary: string;
  caseId: string | null;
  caseName: string | null;
  index: number;
}

export function buildStages(data: ParsedData, spec: StagesSpec, context: ProjectionContext): StagesResult {
  const cases = caseMap(data.cases);
  const target = data.items.find((item) => item.recordId === spec.recordId);
  if (target === undefined) {
    return { view: "stages", chainKey: "", rows: [], options: data.options, revision: context.revision };
  }
  const key = chainKey(target);
  const rows: ChainRow[] = [];
  data.items.forEach((item, index) => {
    if (item.archived) return;
    if (chainKey(item) !== key) return;
    const labels = resolveLabels(item, cases);
    rows.push({
      item,
      primary: labels.primary,
      secondary: labels.secondary,
      caseId: labels.caseId,
      caseName: labels.caseName,
      index,
    });
  });
  rows.sort((a, b) => {
    const t = cmpTime(a.item.createdAt, b.item.createdAt);
    return t !== 0 ? t : a.index - b.index;
  });
  const keys = data.options.primaryColors;
  const out: ItemRow[] = rows.map((row) => toItemRow(row, context.revision, keys));
  return { view: "stages", chainKey: key, rows: out, options: data.options, revision: context.revision };
}
