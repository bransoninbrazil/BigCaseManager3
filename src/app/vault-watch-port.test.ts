import { describe, expect, it, vi } from "vitest";
import { createVaultWatchPort, pathHit, type VaultEventsLike } from "./vault-watch-port";

function fakeVault() {
  const handlers = new Map<string, (f: { path: string }, old?: string) => void>();
  const off: unknown[] = [];
  const vault = {
    on(name: string, cb: (f: { path: string }, old?: string) => void) { handlers.set(name, cb); return name; },
    offref(r: unknown) { off.push(r); },
  } as unknown as VaultEventsLike;
  return { vault, fire: (name: string, path: string, old?: string) => handlers.get(name)?.({ path }, old), off };
}
const PATHS = ["沙盒/data/tables", "沙盒/data/orders", "沙盒/data/people.json", "沙盒/data/people-local.json", "沙盒/data/bots-seed.json"];

describe("vault 监听接口", () => {
  it("pathHit：本身或子路径命中，前缀相同的兄弟不算", () => {
    expect(pathHit(PATHS, "沙盒/data/tables/items.md")).toBe(true);
    expect(pathHit(PATHS, "沙盒/data/people.json")).toBe(true);
    expect(pathHit(PATHS, "沙盒/data/people.json.bak")).toBe(false);
    expect(pathHit(PATHS, "沙盒/data/tables-merge.json")).toBe(false);
    expect(pathHit(PATHS, "沙盒/data/daily/2026-11-16.md")).toBe(false);
  });
  it("create/modify/delete/rename 命中才回调；取消时解绑四个事件", () => {
    const v = fakeVault();
    const cb = vi.fn();
    const stop = createVaultWatchPort(v.vault)(PATHS, cb);
    v.fire("modify", "沙盒/data/tables/items.md");
    v.fire("create", "沙盒/data/orders/gbot/2026-11-16.jsonl");
    v.fire("delete", "其它/笔记.md");
    v.fire("rename", "其它/新.md", "沙盒/data/people-local.json");
    expect(cb).toHaveBeenCalledTimes(3);
    stop();
    expect(v.off).toEqual(["create", "modify", "delete", "rename"]);
  });
});
