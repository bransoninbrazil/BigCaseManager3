import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
import { createSandbox } from "./contract";
import type { Repo } from "../repo/contract";
import { ROOTS, sandboxArchiveOf } from "../repo/contract";
it("sandbox 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

function stubRepo(createSandbox: Repo["createSandbox"]): Repo {
  return {
    load: async () => { throw new Error("stub: load 不应被调用"); },
    commit: async () => { throw new Error("stub: commit 不应被调用"); },
    createSandbox,
  };
}

it("sandbox_exists 原样透出且不 reject", async () => {
  const repo = stubRepo(async () => ({ ok: false, code: "sandbox_exists" }));
  const result = await createSandbox({ repo }).create();
  expect(result).toEqual({ ok: false, error: { code: "sandbox_exists" } });
});

it("rebuild 成功透出 archivedRoot", async () => {
  const archivedRoot = sandboxArchiveOf("20260106-003045");
  const repo = stubRepo(async (options) => {
    if (options?.rebuild === true) {
      return { ok: true, value: { root: ROOTS.sandbox, copied: 2, archivedRoot } };
    }
    return { ok: true, value: { root: ROOTS.sandbox, copied: 2 } };
  });
  const result = await createSandbox({ repo }).create({ rebuild: true });
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.root).toBe(ROOTS.sandbox);
    expect(result.copied).toBe(2);
    expect(result.archivedRoot).toBe(archivedRoot);
  }
});

it("io_failed 原样透出且不 reject", async () => {
  const repo = stubRepo(async () => ({ ok: false, code: "io_failed" }));
  const result = await createSandbox({ repo }).create();
  expect(result).toEqual({ ok: false, error: { code: "io_failed" } });
});
