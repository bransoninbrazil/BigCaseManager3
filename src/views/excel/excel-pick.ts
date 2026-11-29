import type { Options } from "../../modules/store/contract";
import type { ExcelCol, ExcelPort, ExcelRowVM } from "./excel-port";
import type { PickSource } from "./ExcelRowView";
import { KIND_OPTIONS, STATUS_OPTIONS } from "./excel-columns";
import { checkAbbr } from "./excel-format";

export const UNLINKED_LABEL = "未挂大事项";

export interface PickDeps {
  port: ExcelPort;
  options: Options;
  refresh(): void;
  pick(col: ExcelCol, value: string): void;
}

const opt = (v: string): { value: string; label: string } => ({ value: v, label: v });

export function pickPeople(options: Options): string[] {
  return options.people.filter((p) => !p.bot && !p.inactive).map((p) => p.name);
}

export const GROUP_PREFIX = "group:";

/** 人员候选：先人员（不含机器人/停用），后分组（value=group:id，只读，选后展开成成员）。 */
export function peopleOptions(options: Options): { value: string; label: string }[] {
  const groups = (options.peopleGroups ?? []).map((g) => ({ value: GROUP_PREFIX + g.id, label: `分组：${g.name}` }));
  return [...pickPeople(options).map(opt), ...groups];
}

/** 多选切换：点人员=加/去；点分组=把在册非机器人成员并入（已在的不重复）。 */
export function togglePeople(current: readonly string[], value: string, options: Options): string[] {
  if (value.startsWith(GROUP_PREFIX)) {
    const g = (options.peopleGroups ?? []).find((x) => GROUP_PREFIX + x.id === value);
    if (g === undefined) return [...current];
    const allowed = new Set(pickPeople(options));
    const next = [...current];
    for (const id of g.memberIds) {
      const person = options.people.find((p) => p.id === id);
      if (person !== undefined && allowed.has(person.name) && !next.includes(person.name)) next.push(person.name);
    }
    return next;
  }
  return current.includes(value) ? current.filter((n) => n !== value) : [...current, value];
}

export function pickSourceFor(row: ExcelRowVM, col: ExcelCol, deps: PickDeps): PickSource {
  const created = (
    target: ExcelCol,
    w: { ok: true; recordId?: string } | { ok: false; message: string },
    value: string,
  ): string | null => {
    if (!w.ok) return w.message;
    deps.refresh();
    deps.pick(target, value);
    return null;
  };

  switch (col) {
    case "kind":
      return { options: KIND_OPTIONS.map(opt), selected: [row.kind] };
    case "status":
      return { options: STATUS_OPTIONS.map(opt), selected: [row.status] };
    case "primary":
      return { options: deps.options.primaries.map(opt), selected: [row.primary] };
    case "secondary":
      return {
        options: deps.port.optionsFor(row.primary || null, null).secondaries.map(opt),
        selected: [row.secondary],
        newLabel: "新建二级",
        createBlocked: row.primary === "" ? "先选一级" : null,
        onCreate: async (name: string) =>
          created("secondary", await deps.port.createSecondary(row.primary, name), name),
      };
    case "caseName": {
      const cases = deps.port.optionsFor(row.primary || null, row.secondary || null).cases;
      const options: { value: string; label: string }[] = [
        { value: "", label: UNLINKED_LABEL },
        ...cases.map((c) => ({ value: c.caseId, label: c.name })),
      ];
      if (row.caseId !== null && !options.some((o) => o.value === row.caseId)) {
        options.push({ value: row.caseId, label: row.caseName });
      }
      return {
        options,
        selected: [row.caseId ?? ""],
        newLabel: "新建大事项",
        createBlocked: row.secondary === "" ? "先选二级" : null,
        onCreate: async (name: string) => {
          const w = await deps.port.createCase(name, row.primary, row.secondary);
          return created("caseName", w, w.ok ? (w.recordId ?? "") : "");
        },
      };
    }
    case "short":
      return {
        options: deps.port.abbrsOf(row.caseId).map(opt),
        selected: row.short ? [row.short] : [],
        newLabel: "新建简称",
        onCreate: async (name: string) => {
          const err = checkAbbr(name);
          if (err !== null) return err;
          return created("short", await deps.port.createAbbr(row.caseId, name), name);
        },
      };
    case "owners":
      return { options: peopleOptions(deps.options), selected: row.owners, toggle: (v: string) => togglePeople(row.owners, v, deps.options) };
    case "helpers":
      return { options: peopleOptions(deps.options), selected: row.helpers, toggle: (v: string) => togglePeople(row.helpers, v, deps.options) };
    default:
      return { options: [], selected: [] };
  }
}
