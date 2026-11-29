import type { CSSProperties } from "react";

export type ColorKey =
  | "trip"
  | "personal"
  | "work"
  | "course"
  | "misc"
  | "priority"
  | "c1"
  | "c2"
  | "c3"
  | "c4"
  | "c5"
  | "c6"
  | "c7"
  | "c8";

const KEYS: readonly ColorKey[] = [
  "trip",
  "personal",
  "work",
  "course",
  "misc",
  "priority",
  "c1",
  "c2",
  "c3",
  "c4",
  "c5",
  "c6",
  "c7",
  "c8",
];

function isColorKey(key: string): key is ColorKey {
  return (KEYS as readonly string[]).includes(key);
}

export function primaryColor(colorKey: string): string | undefined {
  if (!colorKey) return undefined;
  if (!isColorKey(colorKey)) return undefined;
  return `var(--bcm2-color-${colorKey})`;
}

export interface PrimaryColorProps {
  style: CSSProperties;
  "data-color": ColorKey;
}

/** 唯一实现：同时给出内联 --bcm2-c 与 data-color；空串或未知 key 两者都不写。 */
export function primaryColorStyle(colorKey: string): PrimaryColorProps | undefined {
  const v = primaryColor(colorKey);
  if (!v || !isColorKey(colorKey)) return undefined;
  return { style: { ["--bcm2-c"]: v } as CSSProperties, "data-color": colorKey };
}
