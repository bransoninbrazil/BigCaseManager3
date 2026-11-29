import type { AssignColorKeys, ColorKeyOf } from "../contract";
/** 取自 5.0.4 src/case/v320/view.ts calCode（只读参考）；对应旧色值见 catalog-store/README.md。 */
export const LEGACY_COLOR_KEYS: Readonly<Record<string, string>> = Object.freeze({ 行程: "trip", 个人: "personal", 工作: "work", 课程: "course", 其他: "misc" });
export const PRIORITY_COLOR_KEY = "priority";
export function isPriorityCategory(primary: string, secondary: string): boolean {
  return primary === "工作" && secondary.trim() === "重点";
}
export const COLOR_PALETTE: readonly string[] = Object.freeze(["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"]);
export const assignColorKeys: AssignColorKeys = (primariesInOrder) => {
  const out: Record<string, string> = {};
  primariesInOrder.forEach((primary, i) => {
    const legacy = LEGACY_COLOR_KEYS[primary];
    if (legacy !== undefined) {
      out[primary] = legacy;
      return;
    }
    const palette = COLOR_PALETTE[i % COLOR_PALETTE.length] ?? "";
    out[primary] = palette;
  });
  return out;
};
export const colorKeyOf: ColorKeyOf = (keys, primary, secondary) => {
  if (isPriorityCategory(primary, secondary)) return PRIORITY_COLOR_KEY;
  return keys[primary] ?? "";
};
