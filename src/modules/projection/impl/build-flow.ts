import type { Item, Case, CatalogNode } from "../../schema/contract";
import type { ItemRow, CaseRow, FlowGroup, FlowResult, FlowSpec } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { colorKeyOf, isPriorityCategory } from "../../catalog-store/contract";

interface ChainRow {
  item: Item;
  primary: string;
  secondary: string;
  caseId: string | null;
  caseName: string | null;
  index: number;
}

function stripAll(s: string): string {
  return s.replace(/\s+/g, "");
}

export function splitTitle(title: string): { short: string; work: string } {
  const seps = ["-", "－", "—"];
  let best = -1;
  let bestLen = 0;
  for (const sep of seps) {
    const idx = title.indexOf(sep);
    if (idx >= 0 && (best < 0 || idx < best)) {
      best = idx;
      bestLen = sep.length;
    }
  }
  if (best < 0) return { short: "", work: title.trim() };
  return { short: title.slice(0, best).trim(), work: title.slice(best + bestLen).trim() };
}

export function caseMap(cases: readonly Case[]): ReadonlyMap<string, Case> {
  const m = new Map<string, Case>();
  for (const c of cases) m.set(c.caseId, c);
  return m;
}

export function resolveLabels(item: Item, cases: ReadonlyMap<string, Case>): { primary: string; secondary: string; caseId: string | null; caseName: string | null } {
  const cid = item.caseId;
  if (cid !== null) {
    const c = cases.get(cid);
    if (c !== undefined) return { primary: c.primary, secondary: c.secondary, caseId: cid, caseName: c.name };
  }
  return { primary: item.primary, secondary: item.secondary, caseId: cid, caseName: null };
}

export function chainKey(item: Item): string {
  const { short } = splitTitle(item.name);
  const label = short === "" ? item.name : short;
  if (item.caseId !== null) return stripAll(item.caseId + "|" + label);
  return stripAll(item.primary + "|" + item.secondary + "|" + label);
}

export function cmpTime(a: string | null, b: string | null): number {
  const aa = a ?? "";
  const bb = b ?? "";
  if (aa === bb) return 0;
  return aa < bb ? -1 : 1;
}

function isClosed(item: Item): boolean {
  return item.status === "完成" || item.status === "取消";
}

/**
 * 审合时改（A）：未完档每条链取「最新的未完成行」——先去掉完成/取消再取链最新，
 * 合链（大事项+简称）后链里较早的未完成事项不因较新一条已完成而消失（DECISIONS D7，A 默认，待 GBot 确认）。
 */
function buildChains(items: readonly { item: Item; index: number }[], cases: ReadonlyMap<string, Case>): ChainRow[] {
  const latest = new Map<string, { item: Item; index: number }>();
  items.forEach(({ item, index }) => {
    if (item.archived || isClosed(item)) return;
    const key = chainKey(item);
    const prev = latest.get(key);
    // 审合时改（A）：5.0.4 latestRows 同 createdAt 时后出现者为最新
    if (prev === undefined || cmpTime(item.createdAt, prev.item.createdAt) >= 0) latest.set(key, { item, index });
  });
  const out: ChainRow[] = [];
  for (const { item, index } of latest.values()) {
    const labels = resolveLabels(item, cases);
    out.push({ item, ...labels, index });
  }
  return out;
}

export function doneRows(items: readonly Item[], cases: ReadonlyMap<string, Case>): ChainRow[] {
  const out: ChainRow[] = [];
  items.forEach((item, index) => {
    if (item.archived || item.status !== "完成") return;
    out.push({ item, ...resolveLabels(item, cases), index });
  });
  return out;
}

export function isBotRow(item: Item, bots: ReadonlySet<string>): boolean {
  if (item.owners.length === 0) return false;
  return item.owners.every((o) => bots.has(o));
}

export function whoOf(item: Item, mine: ReadonlySet<string>, normalize: (n: string) => string | null): "mine" | "others" {
  if (mine.size === 0) return "others";
  const names = [...item.owners, ...item.helpers];
  if (names.length === 0) return "mine";
  for (const n of names) {
    if (mine.has(n)) return "mine";
    const norm = normalize(n);
    if (norm !== null && mine.has(norm)) return "mine";
  }
  return "others";
}

function matchesPriority(row: ChainRow): boolean {
  return isPriorityCategory(row.primary, row.secondary);
}

export function applyFilters(rows: readonly ChainRow[], spec: FlowSpec): ChainRow[] {
  let out = rows.slice();
  if (spec.primary !== null) out = out.filter((r) => r.primary === spec.primary);
  if (spec.priority) out = out.filter(matchesPriority);
  if (spec.secondary !== undefined && spec.secondary !== null) out = out.filter((r) => r.secondary === spec.secondary);
  if (spec.owner !== undefined && spec.owner !== null) out = out.filter((r) => r.item.owners.includes(spec.owner!));
  return out;
}

function dueKey(item: Item): string | null {
  return item.due === "" ? null : item.due;
}

function compareRows(a: ChainRow, b: ChainRow): number {
  const da = dueKey(a.item);
  const db = dueKey(b.item);
  if (da !== db) {
    if (da === null) return 1;
    if (db === null) return -1;
    return da < db ? -1 : 1;
  }
  const t = cmpTime(a.item.createdAt, b.item.createdAt);
  return t !== 0 ? t : a.index - b.index;
}

export function toItemRow(
  row: ChainRow,
  revision: number,
  keys: Readonly<Record<string, string>>,
  extras?: { needsSecondary?: boolean; stageCount?: number },
): ItemRow {
  const { short, work } = splitTitle(row.item.name);
  const base: ItemRow = {
    ...row.item,
    primary: row.primary,
    secondary: row.secondary,
    caseId: row.caseId,
    caseName: row.caseName,
    short,
    work,
    revision,
    colorKey: colorKeyOf(keys, row.primary, row.secondary),
  };
  if (extras === undefined) return base;
  const out: ItemRow = { ...base };
  if (extras.needsSecondary !== undefined) out.needsSecondary = extras.needsSecondary;
  if (extras.stageCount !== undefined) out.stageCount = extras.stageCount;
  return out;
}

export function itemRowOf(
  item: Item,
  cases: ReadonlyMap<string, Case>,
  revision: number,
  keys: Readonly<Record<string, string>>,
  catalogNodes: readonly CatalogNode[],
  stageCounts: ReadonlyMap<string, number>,
): ItemRow {
  const labels = resolveLabels(item, cases);
  const row: ChainRow = { item, primary: labels.primary, secondary: labels.secondary, caseId: labels.caseId, caseName: labels.caseName, index: 0 };
  return toItemRow(row, revision, keys, flowExtras(row, catalogNodes, stageCounts));
}

/** 审合时改（A）：残稿未写出 flowExtras / stageCounts / catalogNodes。needsSecondary 用 ChainRow 上已生效的一级/二级（与 resolveLabels 同口径），按该一级的 catalogNodes.secondaries 判断；stageCount 为同链未归档总条数。 */
function flowExtras(
  row: ChainRow,
  catalogNodes: readonly CatalogNode[],
  stageCounts: ReadonlyMap<string, number>,
): { needsSecondary: boolean; stageCount: number } {
  const sec = row.secondary.trim();
  let allowed: readonly string[] = [];
  for (const node of catalogNodes) {
    if (node.primary === row.primary) {
      allowed = node.secondaries;
      break;
    }
  }
  return {
    needsSecondary: sec === "" || !allowed.includes(sec),
    stageCount: stageCounts.get(chainKey(row.item)) ?? 0,
  };
}

export function stageCountsOf(items: readonly Item[]): ReadonlyMap<string, number> {
  const m = new Map<string, number>();
  for (const item of items) {
    if (item.archived) continue;
    const k = chainKey(item);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

function groupKey(row: ChainRow): string {
  return row.primary + "|" + row.secondary + "|" + (row.caseId ?? "none");
}

function parseCaseOrderIds(text: string | null): readonly string[] | null {
  if (text === null || text.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const ids = (parsed as { ids?: unknown }).ids;
  if (!Array.isArray(ids)) return null;
  const out: string[] = [];
  for (const id of ids) if (typeof id === "string") out.push(id);
  return out;
}

function reorderByCaseOrder(order: readonly string[], map: ReadonlyMap<string, ChainRow[]>, ids: readonly string[]): string[] {
  const rank = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i];
    if (id !== undefined && !rank.has(id)) rank.set(id, i);
  }
  const head: { k: string; rank: number }[] = [];
  const tail: string[] = [];
  for (const k of order) {
    const first = map.get(k)?.[0];
    const caseId = first === undefined ? null : first.caseId;
    const r = caseId === null ? undefined : rank.get(caseId);
    if (r === undefined) tail.push(k);
    else head.push({ k, rank: r });
  }
  head.sort((a, b) => a.rank - b.rank);
  const out: string[] = [];
  for (const h of head) out.push(h.k);
  for (const k of tail) out.push(k);
  return out;
}

function buildGroups(rows: readonly ChainRow[], revision: number, keys: Readonly<Record<string, string>>, cases: ReadonlyMap<string, Case>, caseOrderText: string | null, catalogNodes: readonly CatalogNode[], stageCounts: ReadonlyMap<string, number>): FlowGroup[] {
  const order: string[] = [];
  const map = new Map<string, ChainRow[]>();
  for (const r of rows) {
    const k = groupKey(r);
    const arr = map.get(k);
    if (arr === undefined) {
      map.set(k, [r]);
      order.push(k);
    } else arr.push(r);
  }
  const ids = parseCaseOrderIds(caseOrderText);
  const finalOrder = ids === null ? order : reorderByCaseOrder(order, map, ids);
  const groups: FlowGroup[] = [];
  for (const k of finalOrder) {
    const list = (map.get(k) ?? []).slice().sort(compareRows);
    const first = list[0];
    if (first === undefined) continue;
    const c = first.caseId !== null ? cases.get(first.caseId) : undefined;
    const caseRow: CaseRow | null = c !== undefined ? { ...c, revision, colorKey: colorKeyOf(keys, c.primary, c.secondary) } : null;
    groups.push({
      key: k,
      primary: first.primary,
      secondary: first.secondary,
      case: caseRow,
      rows: list.map((r) => toItemRow(r, revision, keys, flowExtras(r, catalogNodes, stageCounts))),
      colorKey: colorKeyOf(keys, first.primary, first.secondary),
    });
  }
  return groups;
}

export function dropBots(rows: readonly ChainRow[], bots: ReadonlySet<string>): ChainRow[] {
  return rows.filter((r) => !isBotRow(r.item, bots));
}

export function whoFilter(rows: readonly ChainRow[], who: FlowSpec["who"], mine: ReadonlySet<string>, normalize: (n: string) => string | null): ChainRow[] {
  if (who === "all") return rows.slice();
  return rows.filter((r) => whoOf(r.item, mine, normalize) === who);
}

/**
 * 审合时改（A）：未完链与 5.0.4 chainRows500 同序——先去归档 → 去机器人 → 谁 → latestRows → 一级/二级/重点。
 * （原实现先取链最新再筛谁，链内新旧两条分属不同人时与 5.0.4 不一致。）
 */
function openChains(data: ParsedData, spec: FlowSpec, who: FlowSpec["who"], mine: ReadonlySet<string>, cases: ReadonlyMap<string, Case>, dropBot: boolean): ChainRow[] {
  const indexed = data.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !dropBot || !isBotRow(item, data.bots))
    .filter(({ item }) => who === "all" || whoOf(item, mine, data.normalize) === who);
  return applyFilters(buildChains(indexed, cases), spec);
}

export function buildFlow(data: ParsedData, spec: FlowSpec, context: ProjectionContext): FlowResult {
  const cases = caseMap(data.cases);
  const keys = data.options.primaryColors;
  const revision = context.revision;
  const openCat = openChains(data, spec, "all", context.mine, cases, false);
  const doneCat = applyFilters(doneRows(data.items, cases), spec);
  const botsHidden = openCat.filter((r) => isBotRow(r.item, data.bots)).length;
  const doneNoBot = dropBots(doneCat, data.bots);
  const openFor = (who: FlowSpec["who"]) => openChains(data, spec, who, context.mine, cases, true);
  const openWho = openFor(spec.who);
  const doneWho = whoFilter(doneNoBot, spec.who, context.mine, data.normalize);
  const doneFor = (who: FlowSpec["who"]) => whoFilter(doneNoBot, who, context.mine, data.normalize).length;
  const whoCount = (who: FlowSpec["who"]) =>
    spec.status === "done" ? doneFor(who) : spec.status === "all" ? openFor(who).length + doneFor(who) : openFor(who).length;
  const selected = spec.status === "done" ? doneWho : spec.status === "all" ? [...openWho, ...doneWho] : openWho;
  const sorted = selected.slice().sort(compareRows);
  const catalogNodes = data.catalog.nodes;
  const stageCounts = stageCountsOf(data.items);
  return {
    view: "flow",
    rows: sorted.map((r) => toItemRow(r, revision, keys, flowExtras(r, catalogNodes, stageCounts))),
    groups: buildGroups(sorted, revision, keys, cases, data.caseOrderText, catalogNodes, stageCounts),
    counts: {
      visible: sorted.length,
      status: { open: openWho.length, done: doneWho.length, all: openWho.length + doneWho.length },
      who: { mine: whoCount("mine"), others: whoCount("others"), all: whoCount("all") },
      botsHidden,
    },
    options: data.options,
    revision,
  };
}
