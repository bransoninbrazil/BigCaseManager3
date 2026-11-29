import { isTimeHhmm, TIME_INVALID_TEXT } from "../../vendor/inline-edit";
import type { ExcelDate } from "./excel-port";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function formatExcelDate(d: ExcelDate | null): string {
  if (d === null) {
    return "";
  }
  const date = d.date;
  if (!DATE_RE.test(date)) {
    return "";
  }
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const base = `${month}月${day}日`;
  if (d.time !== null && d.time !== "") {
    return `${base} ${d.time}`;
  }
  return base;
}

export function checkTime(time: string): string | null {
  const v = time.trim();
  if (v === "") {
    return null;
  }
  if (isTimeHhmm(v)) {
    return null;
  }
  return TIME_INVALID_TEXT;
}

export function checkDate(date: string): string | null {
  const v = date.trim();
  if (v === "") {
    return null;
  }
  if (!DATE_RE.test(v)) {
    return "日期格式不正确。";
  }
  const month = Number(v.slice(5, 7));
  const day = Number(v.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return "日期格式不正确。";
  }
  return null;
}

export function dueInput(date: string, time: string): string | null {
  const d = date.trim();
  if (d === "") {
    return null;
  }
  const t = time.trim();
  if (t === "") {
    return d;
  }
  return `${d}T${t}`;
}

export function targetInput(date: string): string | null {
  const d = date.trim();
  if (d === "") {
    return null;
  }
  return d;
}

export const ABBR_DASH_RE = /[-－—]/;

export function checkAbbr(short: string): string | null {
  if (ABBR_DASH_RE.test(short)) {
    return "简称不能含「-」";
  }
  return null;
}
