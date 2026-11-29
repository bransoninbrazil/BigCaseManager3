import type { TrashEntry } from "../../schema/contract";
import type { TrashRow, TrashResult, TrashSpec } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";

const KINDS: readonly TrashEntry["kind"][] = ["case", "item", "routine", "routine-act", "daily", "daily-group"];

function textOf(rec: Readonly<Record<string, unknown>> | undefined, key: string): string {
  if (rec === undefined) return "";
  const v = rec[key];
  return typeof v === "string" ? v : "";
}

function groupTitle(e: TrashEntry): string {
  const records = e.records ?? {};
  for (const rec of Object.values(records)) {
    const t = textOf(rec, "大事项");
    if (t !== "") return t;
  }
  return "未挂大事项";
}

function groupChildren(e: TrashEntry): readonly { recordId: string; title: string }[] {
  const records = e.records ?? {};
  const ids = e.itemIds ?? Object.keys(records);
  const out: { recordId: string; title: string }[] = [];
  for (const id of ids) {
    const rec = records[id];
    out.push({ recordId: id, title: textOf(rec, "小事项") });
  }
  return out;
}

function toRow(e: TrashEntry, data: ParsedData): TrashRow {
  if (e.kind === "daily-group") {
    return { ...e, title: groupTitle(e), children: groupChildren(e) };
  }
  return { ...e, title: data.trashTitles.get(e.trashId) ?? "" };
}

export function buildTrash(data: ParsedData, spec: TrashSpec, context: ProjectionContext): TrashResult {
  const all = data.trash;
  const byKind = {} as Record<TrashEntry["kind"], number>;
  for (const k of KINDS) byKind[k] = 0;
  for (const e of all) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
  const filtered = spec.kind !== undefined && spec.kind !== "all" ? all.filter((e) => e.kind === spec.kind) : all;
  const rows: TrashRow[] = filtered.map((e) => toRow(e, data));
  return {
    view: "trash",
    rows,
    counts: { all: all.length, visible: rows.length, byKind },
    options: data.options,
    revision: context.revision,
  };
}
