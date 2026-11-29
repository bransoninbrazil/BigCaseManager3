import type { Store } from "../../modules/store/contract";

export type UnknownNames = { has(name: string): boolean };

/**
 * 未识别人名判定：先 trim；能按人员的名字 / 飞书名 / 别名对上的算已识别；
 * 否则看是否在 PeoplePageResult.unrecognized（原样名，同样 trim 后比）里。
 * 数据层不可用或缺字段时一律算已识别。
 */
export function unknownNameSet(store: Store): UnknownNames {
  const unknown = new Set<string>();
  const known = new Set<string>();
  try {
    const r = store.query({ view: "people" });
    for (const u of Array.isArray(r.unrecognized) ? r.unrecognized : []) unknown.add(u.name.trim());
    for (const p of Array.isArray(r.rows) ? r.rows : []) {
      for (const n of [p.name, p.displayName, ...(p.aliases ?? [])]) {
        if (typeof n === "string" && n.trim() !== "") known.add(n.trim());
      }
    }
  } catch {
    return { has: () => false };
  }
  return {
    has(name: string): boolean {
      const t = name.trim();
      return !known.has(t) && unknown.has(t);
    },
  };
}
