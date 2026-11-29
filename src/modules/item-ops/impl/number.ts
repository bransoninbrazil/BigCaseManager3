import type { AllocateNumber } from "../contract";
import type { DiskRecord } from "../../repo/contract";

const TOP = /^U-[A-Z]+-(\d{5})$/;

function numberOf(rec: DiskRecord): string {
  const v = rec["事项编号"];
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v) && typeof v[0] === "string") return v[0].trim();
  return "";
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 唯一编号实现：顶级 `U-<码>-NNNNN`（全表各码共用一个序列）；子事项 `<父号>-NNN`。lockedRecords 须含 trash.json 里的 records。 */
export const allocateNumber: AllocateNumber = (lockedRecords, categoryCode, parentNumber) => {
  const re = parentNumber === null ? TOP : new RegExp(`^${escapeRe(parentNumber)}-(\\d{3})$`);
  let max = 0;
  for (const rec of lockedRecords) {
    const m = re.exec(numberOf(rec));
    if (m !== null) max = Math.max(max, Number(m[1]));
  }
  const next = max + 1;
  return parentNumber === null
    ? `U-${categoryCode}-${String(next).padStart(5, "0")}`
    : `${parentNumber}-${String(next).padStart(3, "0")}`;
};
