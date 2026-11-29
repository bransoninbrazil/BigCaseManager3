/** 唯一时区入口。实现复用 dev-modules/timezone，不在其他模块 new Intl / 手动加减偏移。 */
export interface TimezonePort {
  now(): Date;
  deviceTimeZone(): string;
  storageIso(at: Date): string;
  storageDay(at: Date): string;
  fromLocal(date: string, time: string | null, tz: string): { ok: true; iso: string } | { ok: false; error: string };
  formatLocal(iso: string, tz: string, format: "date" | "time" | "datetime"): string;
  /** 0.0.1 追加（B 需求单 §6）：巴西/墨西哥/中国/越南全部 IANA 区 → "巴西"/"墨西哥"/"中国"/"越南"；其他返回 IANA 名原样。界面自己拼「巴西时间（America/Sao_Paulo）」。 */
  zoneLabel(tz: string): string;
}
export { STORAGE_TIME_ZONE, STORAGE_OFFSET } from "./constants";
export interface TimezoneOptions { now?: () => Date; deviceTimeZone?: string }
export { createTimezone } from "./impl/create-timezone";
/** 各国 IANA 区（含旧别名）。只在本模块定义；zoneLabel 按它查。 */
export { ZONE_COUNTRY } from "./impl/zone-country";
