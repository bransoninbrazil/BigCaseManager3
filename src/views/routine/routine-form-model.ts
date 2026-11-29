import type { RoutineActDraft, RoutineActVM, RoutineGroupDraft, RoutineGroupVM } from "./routine-port";
import { DEFAULT_ZONE_PREF, prefOfZone } from "./cycle-model";

function sameArray(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function newActDraft(today: string): RoutineActDraft {
  return {
    rule: { kind: "daily" },
    time: null,
    startDay: today,
    action: "",
    owners: [],
    helpers: [],
    ownerIds: [],
    helperIds: [],
    tz: DEFAULT_ZONE_PREF,
  };
}

export function actDraftOf(act: RoutineActVM): RoutineActDraft {
  return {
    rule: act.rule,
    time: act.time,
    startDay: act.startDay,
    action: act.title,
    owners: act.owners,
    helpers: act.helpers,
    ownerIds: act.ownerIds,
    helperIds: act.helperIds,
    tz: prefOfZone(act.tz),
  };
}

export function groupDraftOf(group: RoutineGroupVM): RoutineGroupDraft {
  return {
    name: group.name,
    primary: group.primary,
    secondary: group.secondary,
    note: group.note,
  };
}

export function emptyGroupDraft(primary: string): RoutineGroupDraft {
  return { name: "", primary, secondary: "", note: null };
}

export function actPatch(act: RoutineActVM, d: RoutineActDraft): Partial<RoutineActDraft> {
  const base = actDraftOf(act);
  const patch: Partial<RoutineActDraft> = {};
  if (!act.readOnly && JSON.stringify(base.rule) !== JSON.stringify(d.rule)) {
    patch.rule = d.rule;
  }
  if (base.time !== d.time) {
    patch.time = d.time;
  }
  if (base.startDay !== d.startDay) {
    patch.startDay = d.startDay;
  }
  if (base.action !== d.action) {
    patch.action = d.action;
  }
  if (base.tz !== d.tz) {
    patch.tz = d.tz;
  }
  const ownersChanged = !sameArray(base.owners, d.owners);
  const ownerIdsChanged = !sameArray(base.ownerIds ?? [], d.ownerIds ?? []);
  if (ownersChanged || ownerIdsChanged) {
    patch.owners = d.owners;
    patch.ownerIds = d.ownerIds;
  }
  const helpersChanged = !sameArray(base.helpers, d.helpers);
  const helperIdsChanged = !sameArray(base.helperIds ?? [], d.helperIds ?? []);
  if (helpersChanged || helperIdsChanged) {
    patch.helpers = d.helpers;
    patch.helperIds = d.helperIds;
  }
  return patch;
}

export function groupPatch(group: RoutineGroupVM, d: RoutineGroupDraft): Partial<RoutineGroupDraft> {
  const patch: Partial<RoutineGroupDraft> = {};
  if (group.name !== d.name) {
    patch.name = d.name;
  }
  if (group.primary !== d.primary) {
    patch.primary = d.primary;
  }
  if (group.secondary !== d.secondary) {
    patch.secondary = d.secondary;
  }
  if (group.note !== d.note) {
    patch.note = d.note;
  }
  return patch;
}

export function validateAct(d: RoutineActDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (d.action.trim() === "") {
    errors.action = "请填写动作内容";
  }
  if (d.startDay === "") {
    errors.startDay = "请选择开始日期";
  }
  return errors;
}

export function validateGroup(d: RoutineGroupDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (d.name.trim() === "") {
    errors.name = "请填写例行名称";
  }
  if (d.primary === "") {
    errors.primary = "请选择一级";
  }
  return errors;
}
