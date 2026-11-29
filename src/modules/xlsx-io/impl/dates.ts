/** 上传日期：YYYY-MM-DD、YYYY/M/D、Excel 序列；导出东八区 YYYY-MM-DD 或 YYYY-MM-DD HH:MM。 */
const DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DATE_SLASH = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/;
const DATE_TIME_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::\d{2})?$/;
const DATE_TIME_SLASH = /^(\d{4})\/(\d{1,2})\/(\d{1,2})[ T](\d{1,2}):(\d{2})(?::\d{2})?$/;

export function isExcelSerial(raw: string): boolean {
  if (!/^\d+(\.\d+)?$/.test(raw.trim())) return false;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 && n < 100000;
}

function pad(n: number, w = 2): string {
  return String(n).padStart(w, "0");
}

function ymd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = Date.UTC(y, m - 1, d);
  if (new Date(dt).getUTCFullYear() !== y || new Date(dt).getUTCMonth() !== m - 1 || new Date(dt).getUTCDate() !== d) return null;
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

function hm(h: number, mi: number): string | null {
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}

/** Excel 序列：1899-12-30 起算（兼容 1900 闰年 bug：序列 >=60 已含虚 1900-02-29）。只取日期+时刻。 */
export function fromExcelSerial(n: number): { date: string; time: string | null } | null {
  if (!Number.isFinite(n) || n < 1) return null;
  const ms = Math.round((n - 25569) * 86400 * 1000);
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return null;
  const date = `${pad(dt.getUTCFullYear(), 4)}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  const h = dt.getUTCHours();
  const mi = dt.getUTCMinutes();
  const frac = Math.abs(n - Math.floor(n));
  const time = frac < 1e-9 && h === 0 && mi === 0 ? null : hm(h, mi);
  // 若小数部分极小但用户意在仅日期，time 为 null；若有可分辨的时刻（含刚好 00:00 且带了小数 0 而我们无法区分）—
  // 00:00 只有在「有时刻语义」时保留。序列整数 → 仅日期；有小数 → 带时刻（0.0 视作整数）。
  return { date, time };
}

export type ParsedInstant = { date: string; time: string | null };

/** withTime=false 时拒绝带时刻的字符串（目标完成）。 */
export function parseImportInstant(raw: string, withTime: boolean): ParsedInstant | null {
  const s = raw.trim();
  if (s === "") return null;
  if (isExcelSerial(s)) {
    const got = fromExcelSerial(Number(s));
    if (got === null) return null;
    if (!withTime) return { date: got.date, time: null };
    return got;
  }
  let m = DATE_TIME_RE.exec(s) ?? DATE_TIME_SLASH.exec(s);
  if (m) {
    if (!withTime) return null;
    const date = ymd(Number(m[1]), Number(m[2]), Number(m[3]));
    const time = hm(Number(m[4]), Number(m[5]));
    if (date === null || time === null) return null;
    return { date, time };
  }
  m = DATE_RE.exec(s) ?? DATE_SLASH.exec(s);
  if (!m) return null;
  const date = ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  if (date === null) return null;
  return { date, time: null };
}

/** 仅日期原样；带时刻时由调用方用 TimezonePort.fromLocal 转存储时区。 */
export function toStorageDate(inst: ParsedInstant): string {
  return inst.date;
}


export function formatExportInstant(isoOrDate: string | null, withTimeFallback: boolean): string {
  if (isoOrDate === null || isoOrDate.trim() === "") return "";
  const s = isoOrDate.trim();
  if (!s.includes("T")) return s.slice(0, 10);
  // 由调用方先用 TimezonePort 换到东八区；这里只整理已是墙钟的串。
  const inst = parseImportInstant(s.replace("T", " ").replace(/\+.*$/, "").replace(/\.\d+$/, ""), true);
  if (inst === null) return s.slice(0, 16).replace("T", " ");
  return inst.time === null && !withTimeFallback ? inst.date : `${inst.date} ${inst.time ?? "00:00"}`;
}
