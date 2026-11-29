import { afterEach, expect, it, vi } from "vitest";
import { createSafeWriteV2 } from "../modules/safe-write/contract";
import { wrapAdapter } from "./deps";

function signal() {
  let notify!: () => void;
  const promise = new Promise<void>((resolve) => { notify = resolve; });
  return { promise, notify };
}

function overwritingAdapter(beforeRename?: (to: string) => Promise<void>) {
  const files = new Map<string, string>();
  return {
    files,
    async list(folder: string) {
      return { folders: [], files: [...files.keys()].filter((p) => p.slice(0, p.lastIndexOf("/")) === folder) };
    },
    async read(path: string) {
      if (!files.has(path)) throw new Error("ENOENT");
      return files.get(path)!;
    },
    async write(path: string, text: string) { files.set(path, text); },
    async remove(path: string) { files.delete(path); },
    async mkdir() {},
    async rename(from: string, to: string) {
      await beforeRename?.(to);
      files.set(to, await this.read(from));
      files.delete(from);
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

it.each([true, false])("refuses competing claims before the disk marker exists (Web Locks available: %s)", async (withWebLocks) => {
  const held = new Set<string>();
  const request = vi.fn(async (name: string, opts: { ifAvailable?: boolean }, run: (lock: object | null) => Promise<unknown>) => {
    expect(opts.ifAvailable).toBe(true);
    if (held.has(name)) return run(null);
    held.add(name);
    try { return await run({}); } finally { held.delete(name); }
  });
  vi.stubGlobal("navigator", withWebLocks ? { locks: { request } } : {});
  const started = signal();
  const proceed = signal();
  const lockPath = "_sw/locks/shared.lock";
  let firstRename = true;
  const adapter = overwritingAdapter(async (to) => {
    if (to === lockPath && firstRename) {
      firstRename = false;
      started.notify();
      await proceed.promise;
    }
  });
  const open = () => createSafeWriteV2(wrapAdapter(adapter, "vault"), { readSeq: () => null });
  const first = open().transaction("shared", async () => "first");
  try {
    await started.promise;
    expect(adapter.files.has(lockPath)).toBe(false);
    const second = vi.fn(async () => "second");
    await expect(open().transaction("shared", second)).rejects.toMatchObject({ code: "seq_conflict" });
    expect(second).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(withWebLocks ? 2 : 0);
  } finally {
    proceed.notify();
    await first;
  }
  await expect(open().transaction("shared", async () => "retry")).resolves.toBe("retry");
});

it("preserves an existing lock on adapters that overwrite rename targets", async () => {
  const adapter = overwritingAdapter();
  const lockPath = "_sw/locks/shared.lock";
  adapter.files.set(lockPath, "previous writer");
  const sw = createSafeWriteV2(wrapAdapter(adapter, "vault"), { readSeq: () => null });
  const work = vi.fn(async () => true);
  await expect(sw.transaction("shared", work)).rejects.toMatchObject({ code: "seq_conflict" });
  expect(work).not.toHaveBeenCalled();
  expect([...adapter.files]).toEqual([[lockPath, "previous writer"]]);
});
