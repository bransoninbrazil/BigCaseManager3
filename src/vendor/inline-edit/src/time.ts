export const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const TIME_INVALID_TEXT = "时间格式不正确。";

export function isTimeHhmm(v: string): boolean {
  return TIME_HHMM_RE.test(v);
}

export function invalidTimeText(time: string, date = ""): string {
  const t = time.trim();
  if (t === "") return "时刻须为 HH:mm";
  if (isTimeHhmm(t) && !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) return "时刻须为 HH:mm";
  return TIME_INVALID_TEXT;
}
