import { describe, it, expect } from "vitest";
import { createRegistry } from "./registry";
import type { ViewDef } from "../views/shared/services";

function def(id: string, slot: "tab" | "side", order: number): ViewDef {
  return { id, title: id, slot, order, render: () => null as never };
}

describe("registry", () => {
  it("注册并按 slot 排序", () => {
    const r = createRegistry();
    r.registerView(def("b", "tab", 20));
    r.registerView(def("a", "tab", 10));
    r.registerView(def("s", "side", 5));
    expect(r.listViews("tab").map((v) => v.id)).toEqual(["a", "b"]);
    expect(r.listViews("side").map((v) => v.id)).toEqual(["s"]);
    expect(r.listViews().length).toBe(3);
  });
  it("重复 id 抛错", () => {
    const r = createRegistry();
    r.registerView(def("a", "tab", 1));
    expect(() => r.registerView(def("a", "tab", 2))).toThrow();
  });
  it("新视图无需改 AppShell", () => {
    const r = createRegistry();
    r.registerView(def("x", "tab", 1));
    expect(r.listViews("tab")[0]?.id).toBe("x");
  });
});
