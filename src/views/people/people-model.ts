import type { GroupVM, PeopleVM, PersonVM } from "./people-port";

export const MISSING_TEXT = "当前人员库为空。";

export type PeopleAsk =
  | { kind: "deactivate"; person: PersonVM }
  | { kind: "delete"; person: PersonVM }
  | { kind: "delete-group"; group: GroupVM };

/** 「共 N 人 · M 个分组 · K 条待飞书确认」。 */
export function countsText(vm: PeopleVM): string {
  return `共 ${vm.counts.people} 人 · ${vm.counts.groups} 个分组 · ${vm.counts.awaiting} 条待飞书确认`;
}

export function askTitle(a: PeopleAsk): string {
  if (a.kind === "deactivate") return `停用 ${a.person.displayName}？`;
  if (a.kind === "delete") return `删除 ${a.person.displayName}？`;
  return `删除分组 ${a.group.name}？`;
}

export function askText(a: PeopleAsk): string {
  if (a.kind === "deactivate") return "停用后不进选人列表，可在「已停用」里改回在用。";
  if (a.kind === "delete") return "进回收站，可恢复；历史事项上的名字原样保留。";
  return "只删分组，不删组里的人。";
}

export function askOk(a: PeopleAsk): string {
  return a.kind === "deactivate" ? "停用" : "删除";
}

export function groupNames(vm: PeopleVM, ids: readonly string[]): string {
  const out: string[] = [];
  for (const id of ids) {
    const g = vm.groups.find((x) => x.id === id);
    if (g !== undefined) out.push(g.name);
  }
  return out.join("、");
}
