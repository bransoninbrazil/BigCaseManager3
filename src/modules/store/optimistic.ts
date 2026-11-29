/** 0.0.2 乐观更新（纯函数，不读写、不依赖 store 运行时）。 */
import type { CaseRow, FlowGroup, FlowResult, ItemRow, MoveTarget } from "./contract";
export interface MoveIntent { recordId: string; to: MoveTarget; due?: string | null }

function groupKeyOf(primary: string, secondary: string, caseId: string | null): string {
  return `${primary}|${secondary}|${caseId ?? "none"}`;
}

function findCase(cases: readonly CaseRow[], caseId: string | null): CaseRow | null {
  if (caseId === null) return null;
  for (const c of cases) if (c.caseId === caseId) return c;
  return null;
}

function locateRow(base: FlowResult, recordId: string): { row: ItemRow; group: FlowGroup } | null {
  for (const g of base.groups) {
    for (const r of g.rows) if (r.recordId === recordId) return { row: r, group: g };
  }
  return null;
}

function withRow(row: ItemRow, to: MoveTarget, cases: readonly CaseRow[], due: string | null | undefined): ItemRow {
  const c = findCase(cases, to.caseId);
  const primary = c ? c.primary : to.primary;
  const secondary = c ? c.secondary : to.secondary;
  const next: ItemRow = { ...row, caseId: to.caseId, primary, secondary, caseName: c ? c.name : null };
  if (due !== undefined) next.due = due;
  return next;
}

function makeGroup(to: MoveTarget, cases: readonly CaseRow[], rows: readonly ItemRow[]): FlowGroup {
  const c = findCase(cases, to.caseId);
  const primary = c ? c.primary : to.primary;
  const secondary = c ? c.secondary : to.secondary;
  return {
    key: groupKeyOf(primary, secondary, to.caseId),
    primary,
    secondary,
    case: c,
    rows,
    colorKey: c ? c.caseId : `${primary}|${secondary}`,
  };
}

/** 把行移到目标组（groupKey 同 projection：一级|二级|caseId 或 none；caseId 非 null 时标签取 cases 里的大事项）；counts 不变；不改 base。 */
export function optimisticMove(base: FlowResult, intent: MoveIntent, cases: readonly CaseRow[]): FlowResult {
  const found = locateRow(base, intent.recordId);
  if (!found) return base;
  const moved = withRow(found.row, intent.to, cases, intent.due);
  const targetKey = groupKeyOf(moved.primary, moved.secondary, moved.caseId);
  const groups: FlowGroup[] = [];
  let placed = false;
  for (const g of base.groups) {
    if (g.key === found.group.key) {
      const rest = g.rows.filter((r) => r.recordId !== intent.recordId);
      if (g.key === targetKey) {
        groups.push({ ...g, rows: [...rest, moved] });
        placed = true;
      } else if (rest.length > 0) {
        groups.push({ ...g, rows: rest });
      }
      continue;
    }
    if (g.key === targetKey) {
      groups.push({ ...g, rows: [...g.rows, moved] });
      placed = true;
      continue;
    }
    groups.push(g);
  }
  if (!placed) {
    const fresh = makeGroup(intent.to, cases, [moved]);
    const noneIdx = groups.findIndex((g) => g.case === null);
    if (noneIdx >= 0) groups.splice(noneIdx, 0, fresh);
    else groups.push(fresh);
  }
  const rows = base.rows.map((r) => (r.recordId === intent.recordId ? moved : r));
  return { ...base, groups, rows };
}

/** 把 caseId 的组挪到 beforeCaseId 的组之前（null = 末尾）；不改 base。 */
export function optimisticReorder(base: FlowResult, caseId: string, beforeCaseId: string | null): FlowResult {
  const from = base.groups.findIndex((g) => g.case !== null && g.case.caseId === caseId);
  if (from < 0) return base;
  const moving = base.groups[from];
  if (!moving) return base;
  const rest = base.groups.filter((_, i) => i !== from);
  if (beforeCaseId === null) {
    return { ...base, groups: [...rest, moving] };
  }
  const at = rest.findIndex((g) => g.case !== null && g.case.caseId === beforeCaseId);
  if (at < 0) return { ...base, groups: [...rest, moving] };
  const groups = [...rest.slice(0, at), moving, ...rest.slice(at)];
  return { ...base, groups };
}
