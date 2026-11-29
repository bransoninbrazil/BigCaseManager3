import type { RoutineAct } from "../contract";
import type { DiskAct, ZonePref } from "../../recurrence/contract";
import { toDiskCycle, kindForCycle, textForAct } from "../../recurrence/contract";

const ZONE_BY_PREF: Record<Exclude<ZonePref, "跟随系统">, string> = {
  巴西: "America/Sao_Paulo",
  墨西哥: "America/Mexico_City",
  中国: "Asia/Shanghai",
  越南: "Asia/Ho_Chi_Minh",
};

function isZonePref(tz: string): tz is ZonePref {
  return tz === "巴西" || tz === "墨西哥" || tz === "中国" || tz === "越南" || tz === "跟随系统";
}

function diskTz(tz: string, tzPrefOf?: (tz: string) => ZonePref): string {
  if (tz === "system") return "system";
  if (isZonePref(tz)) {
    if (tz === "跟随系统") return "system";
    return ZONE_BY_PREF[tz];
  }
  if (tzPrefOf) {
    const pref = tzPrefOf(tz);
    if (pref === "跟随系统") return "system";
    return ZONE_BY_PREF[pref];
  }
  return tz;
}

/** 把内存动作写成 5.0.4 磁盘数组（v:330，无 acts 键）。 */
export function serializeRoutineActs(acts: readonly RoutineAct[], groupId: string, tzPrefOf?: (tz: string) => ZonePref): DiskAct[] {
  return acts.map((act, index) => {
    const out: DiskAct = {
      v: 330,
      id: act.id || `${groupId}#${index}`,
      kind: kindForCycle(act.rule),
      text: textForAct(act.rule, act.time, act.action, act.startDay),
      cycle: toDiskCycle(act.rule),
      time: act.time,
      start: act.startDay,
      action: act.action,
      owners: act.owners,
      helpers: act.helpers,
      tz: diskTz(act.tz, tzPrefOf),
    };
    if (act.ownerIds.length > 0 || act.helperIds.length > 0) {
      return { ...out, person_ids: { owners: act.ownerIds, helpers: act.helperIds } };
    }
    return out;
  });
}
