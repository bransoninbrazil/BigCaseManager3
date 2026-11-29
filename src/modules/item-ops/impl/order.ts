/** a-002-02：case-order ids 重排（纯函数，不改入参）。 */
import type { Snapshot } from "../../repo/contract";
import { buildProjection } from "../../projection/contract";
export function reorderIds(current: readonly string[], fallbackIds: readonly string[], caseId: string, beforeCaseId: string | null): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of current) {
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  for (const id of fallbackIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  const from = ids.indexOf(caseId);
  if (from < 0) return ids;
  if (beforeCaseId === caseId) return ids;
  ids.splice(from, 1);
  if (beforeCaseId === null) {
    ids.push(caseId);
    return ids;
  }
  const to = ids.indexOf(beforeCaseId);
  if (to < 0) {
    ids.push(caseId);
    return ids;
  }
  ids.splice(to, 0, caseId);
  return ids;
}

/** a-002-04a：0.0.1 flow 默认视图大事项组序（忽略 case-order.json）。 */
export function defaultViewCaseIds(snapshot: Snapshot): string[] {
  const files: Snapshot["files"] = {
    ...snapshot.files,
    caseOrder: { key: "caseOrder", text: null, seq: null },
  };
  const bare: Snapshot = { ...snapshot, files };
  const projection = buildProjection(bare, {
    mine: new Set<string>(),
    options: {
      primaries: [],
      secondaries: [],
      cases: [],
      abbrs: [],
      people: [],
      primaryColors: {},
      priorityColorKey: "",
    },
    revision: 0,
  });
  const flow = projection.query({
    view: "flow",
    primary: null,
    priority: false,
    who: "all",
    status: "open",
  });
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const group of flow.groups) {
    const row = group.case;
    if (row === null) continue;
    const id = row.caseId;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}
/** a-002-04a：无文件时 defaultViewIds 在前；有文件时 fileIds 在前，其余保持相对序。 */
export function mergeCaseOrder(fileIds: readonly string[] | null, defaultViewIds: readonly string[], restIds: readonly string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  if (fileIds !== null) {
    for (const id of fileIds) push(id);
  }
  for (const id of defaultViewIds) push(id);
  for (const id of restIds) push(id);
  return out;
}

