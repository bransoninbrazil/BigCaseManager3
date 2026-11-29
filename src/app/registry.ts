import type { ViewDef } from "../views/shared/services";

export interface Registry {
  registerView(def: ViewDef): void;
  listViews(slot?: "tab" | "side"): ViewDef[];
}

export function createRegistry(): Registry {
  const map = new Map<string, ViewDef>();
  return {
    registerView(def: ViewDef): void {
      if (map.has(def.id)) {
        throw new Error(`视图 id 重复: ${def.id}`);
      }
      map.set(def.id, def);
    },
    listViews(slot?: "tab" | "side"): ViewDef[] {
      const all = [...map.values()];
      const filtered = slot ? all.filter((v) => v.slot === slot) : all;
      return filtered.sort((a, b) => a.order - b.order);
    },
  };
}
