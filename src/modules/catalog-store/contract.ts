import type { CatalogNode } from "../schema/contract";
export interface Catalog {
  nodes: readonly CatalogNode[];
  abbrs: readonly { caseId: string | null; name: string }[];
}
export interface CatalogStore { read(): Catalog }
/**
 * 0.0.1 追加：一级颜色键（不写文件）。
 * 规则：旧插件已有的 5 个一级沿用旧键 行程 trip / 个人 personal / 工作 work / 课程 course / 其他 gm；
 * 工作›重点（二级去空白小写 = priority）的行和分组用 PRIORITY_COLOR_KEY "priority"；
 * 其他一级：按它在 categories.json primaries 里的下标 i 取 COLOR_PALETTE[i % COLOR_PALETTE.length]（稳定、循环）。
 */
export type AssignColorKeys = (primariesInOrder: readonly string[]) => Readonly<Record<string, string>>;
export type ColorKeyOf = (keys: Readonly<Record<string, string>>, primary: string, secondary: string) => string;
export { LEGACY_COLOR_KEYS, COLOR_PALETTE, PRIORITY_COLOR_KEY, assignColorKeys, colorKeyOf, isPriorityCategory } from "./impl/colors";
export { createCatalogStore } from "./impl/create-catalog-store";
/** 目录「未分二级」行的界面显示名。数据层 CatalogEntry.name 为 ""，靠 unassigned:true 识别。不进 catalog.json / categories.json。 */
export const UNASSIGNED_SECONDARY_NAME = "未分二级";
