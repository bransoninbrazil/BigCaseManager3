/** 审合时改（A）：残稿计数用了 item 自身标签且共享简称只计 caseId===null。改为 resolveLabels（跟大事项走），一级=已登记二级之和 + 空二级「未分二级」行，共享简称计全部同名简称事项。 */
import type { CatalogSpec, CatalogResult, CatalogEntry, CatalogCounts, Options } from "../../store/contract";
import type { Item } from "../../schema/contract";
import type { ParsedData } from "./build-projection";
import { caseMap, resolveLabels, splitTitle } from "./build-flow";

interface Tally {
  open: number;
  done: number;
  cancelled: number;
}

function emptyTally(): Tally {
  return { open: 0, done: 0, cancelled: 0 };
}

function addStatus(tally: Tally, status: Item["status"]): void {
  if (status === "完成") tally.done += 1;
  else if (status === "取消") tally.cancelled += 1;
  else tally.open += 1;
}

function toCounts(tally: Tally): CatalogCounts {
  return { open: tally.open, done: tally.done, cancelled: tally.cancelled };
}

function mergeTally(into: Tally, from: Tally): void {
  into.open += from.open;
  into.done += from.done;
  into.cancelled += from.cancelled;
}

function ensure(map: Map<string, Tally>, key: string): Tally {
  let t = map.get(key);
  if (t === undefined) {
    t = emptyTally();
    map.set(key, t);
  }
  return t;
}

export function buildCatalog(data: ParsedData, _spec: CatalogSpec, revision: number): CatalogResult {
  const options: Options = data.options;
  const catalog = data.catalog;
  const cases = caseMap(data.cases);

  const secondaryTally = new Map<string, Tally>();
  const caseTally = new Map<string, Tally>();
  const abbrCaseTally = new Map<string, Tally>();
  const abbrSharedTally = new Map<string, Tally>();

  for (const item of data.items) {
    if (item.archived) continue;
    const labels = resolveLabels(item, cases);
    addStatus(ensure(secondaryTally, labels.primary + "\u0000" + labels.secondary.trim()), item.status);
    if (item.caseId !== null) addStatus(ensure(caseTally, item.caseId), item.status);
    const short = splitTitle(item.name).short;
    addStatus(ensure(abbrSharedTally, short), item.status);
    if (item.caseId !== null) addStatus(ensure(abbrCaseTally, item.caseId + "\u0000" + short), item.status);
  }

  const rows: CatalogEntry[] = [];

  for (const node of catalog.nodes) {
    const pTally = emptyTally();
    rows.push({
      id: "p:" + node.primary,
      name: node.primary,
      parentId: null,
      level: 0,
      kind: "primary",
      writable: false,
      counts: toCounts(pTally),
      deletable: false,
      code: node.code,
    });
    const primaryRow = rows[rows.length - 1]!;

    for (const secondary of node.secondaries) {
      const sTally = secondaryTally.get(node.primary + "\u0000" + secondary) ?? emptyTally();
      mergeTally(pTally, sTally);
      rows.push({
        id: "s:" + node.primary + "/" + secondary,
        name: secondary,
        parentId: "p:" + node.primary,
        level: 1,
        kind: "secondary",
        writable: true,
        counts: toCounts(sTally),
        deletable: sTally.open === 0,
      });
    }
    const uTally = secondaryTally.get(node.primary + "\u0000") ?? emptyTally();
    const hasUnassignedCase = data.cases.some((c) => c.archived !== true && c.primary === node.primary && c.secondary.trim() === "");
    if (uTally.open + uTally.done + uTally.cancelled > 0 || hasUnassignedCase) {
      mergeTally(pTally, uTally);
      rows.push({
        id: "s:" + node.primary + "/",
        name: "",
        parentId: "p:" + node.primary,
        level: 1,
        kind: "secondary",
        writable: false,
        counts: toCounts(uTally),
        deletable: false,
        unassigned: true,
      });
    }
    primaryRow.counts = toCounts(pTally);
  }

  for (const c of data.cases) {
    if (c.archived === true) continue;
    const cTally = caseTally.get(c.caseId) ?? emptyTally();
    rows.push({
      id: "c:" + c.caseId,
      name: c.name,
      parentId: "s:" + c.primary + "/" + c.secondary,
      level: 2,
      kind: "case",
      writable: true,
      counts: toCounts(cTally),
      deletable: cTally.open === 0,
    });
  }

  for (const abbr of catalog.abbrs) {
    const caseId = abbr.caseId;
    const aTally = caseId === null
      ? (abbrSharedTally.get(abbr.name) ?? emptyTally())
      : (abbrCaseTally.get(caseId + "\u0000" + abbr.name) ?? emptyTally());
    rows.push({
      id: "a:" + (caseId === null ? "*" : caseId) + "/" + abbr.name,
      name: abbr.name,
      parentId: caseId === null ? null : "c:" + caseId,
      level: 3,
      kind: "abbr",
      writable: true,
      counts: toCounts(aTally),
      deletable: aTally.open === 0,
    });
  }

  return { view: "catalog", rows, options, revision };
}
