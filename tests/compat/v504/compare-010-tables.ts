/** 从表文件抽取记录 ID 与事项编号，不含标题或姓名。 */
import type { FilePort } from "../../../src/modules/safe-write/contract";
import type { IdNumber, TrashRef } from "./compare-010-types";
import { maxNumbers, uniq } from "./compare-010-types";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
}
function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return "";
}
function recs(text: string | null): Record<string, unknown>[] {
  if (text === null) return [];
  try {
    const rec = asRecord(JSON.parse(text));
    const rows = rec && Array.isArray(rec["records"]) ? rec["records"] : [];
    return rows.map((x) => asRecord(x)).filter((x): x is Record<string, unknown> => x !== null);
  } catch {
    return [];
  }
}
function idNumber(r: Record<string, unknown>): IdNumber {
  return { id: textOf(r["record_id"]), number: textOf(r["事项编号"]) };
}
async function read(files: Pick<FilePort, "read">, path: string): Promise<string | null> {
  try { return await files.read(path); } catch { return null; }
}

export async function collectTables(files: Pick<FilePort, "read">, paths: Record<"pending" | "daily" | "routine" | "trash", string>): Promise<{
  pending: IdNumber[];
  cases: IdNumber[];
  dailies: IdNumber[];
  routineGroups: IdNumber[];
  routineActs: string[];
  trash: TrashRef[];
  maxNumbers: Record<string, string>;
}> {
  const pendingRaw = recs(await read(files, paths.pending));
  const pending: IdNumber[] = [];
  const cases: IdNumber[] = [];
  for (const r of pendingRaw) {
    const row = idNumber(r);
    if (row.id === "") continue;
    const level = textOf(r["层级"]);
    if (level === "大事项" || level === "大目标") cases.push(row);
    else pending.push(row);
  }
  const dailies = recs(await read(files, paths.daily)).map(idNumber).filter((x) => x.id !== "");
  const routineRaw = recs(await read(files, paths.routine));
  const routineGroups = routineRaw.map(idNumber).filter((x) => x.id !== "");
  const routineActs: string[] = [];
  for (const r of routineRaw) {
    const gid = textOf(r["record_id"]);
    const acts = Array.isArray(r["动作"]) ? r["动作"] : (Array.isArray(r["acts"]) ? r["acts"] : []);
    for (const a of acts) {
      const rec = asRecord(a);
      const aid = rec ? textOf(rec["actId"] ?? rec["id"] ?? rec["动作ID"]) : "";
      if (gid !== "" && aid !== "") routineActs.push(`${gid}#${aid}`);
    }
  }
  let trash: TrashRef[] = [];
  const trashText = await read(files, paths.trash);
  if (trashText !== null) {
    try {
      const rec = asRecord(JSON.parse(trashText));
      const entries = rec && Array.isArray(rec["entries"]) ? rec["entries"] : [];
      trash = entries.map((e) => {
        const row = asRecord(e) ?? {};
        const ids = Array.isArray(row["itemIds"]) ? row["itemIds"].map((x) => String(x)) : [];
        if (ids.length === 0 && typeof row["groupId"] === "string") ids.push(row["groupId"]);
        const recsMap = asRecord(row["records"]);
        if (ids.length === 0 && recsMap) ids.push(...Object.keys(recsMap));
        return { trashId: textOf(row["trashId"] ?? row["id"]), kind: textOf(row["kind"] ?? row["type"]), ids: uniq(ids) };
      }).filter((x) => x.trashId !== "");
    } catch { trash = []; }
  }
  const nums = [...pending, ...cases, ...dailies, ...routineGroups].map((x) => x.number).filter((n) => n !== "");
  return {
    pending: pending.sort((a, b) => a.id.localeCompare(b.id)),
    cases: cases.sort((a, b) => a.id.localeCompare(b.id)),
    dailies: dailies.sort((a, b) => a.id.localeCompare(b.id)),
    routineGroups: routineGroups.sort((a, b) => a.id.localeCompare(b.id)),
    routineActs: uniq(routineActs),
    trash: trash.sort((a, b) => a.trashId.localeCompare(b.trashId)),
    maxNumbers: maxNumbers(nums),
  };
}
