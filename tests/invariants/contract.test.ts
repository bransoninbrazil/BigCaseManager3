import { expect, it } from "vitest";
import { FILES, ROOTS } from "../../src/modules/repo/contract";
it("地基：人员只读、正式和沙盒根分离", () => {
  expect(FILES.people.writable).toBe(false);
  expect(ROOTS.readonly).not.toBe(ROOTS.sandbox);
});
it("沙盒分层（审合 19:17）：数据在 <沙盒根>/data/，锁/清单/回收在沙盒根内、data/ 外", async () => {
  const { SANDBOX_DIRS, sandboxArchiveOf } = await import("../../src/modules/repo/contract");
  expect(ROOTS.sandbox).toBe(`${ROOTS.sandboxHome}data/`);
  for (const d of [SANDBOX_DIRS.manifestDir, SANDBOX_DIRS.lockDir, SANDBOX_DIRS.trashDir, sandboxArchiveOf("20260105-230000")]) {
    expect(d.startsWith(ROOTS.sandboxHome)).toBe(true);
    expect(d.startsWith(ROOTS.sandbox)).toBe(false);
  }
});
