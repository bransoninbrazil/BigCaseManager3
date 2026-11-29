import { describe, expect, it, vi } from "vitest";
import { ensureEditionWritable, loadEditionSettings } from "./edition-settings";

import { wrapAdapter } from "./deps";

const configDir = ".custom-settings";
const legacy = configDir + "/plugins/bigcase-manager-3";
const config = configDir + "/community-plugins.json";

function mockVault(files: Record<string, string>) {
  const adapter = {
    exists: async (path: string) => Object.hasOwn(files, path),
    read: vi.fn(async (path: string) => {
      if (!Object.hasOwn(files, path)) throw new Error("missing file");
      return files[path]!;
    }),
  };
  return { configDir, adapter };
}

describe("public edition setup", () => {
  it("starts with blank settings in a fresh vault without reading any records", async () => {
    const vault = mockVault({});
    expect(await loadEditionSettings(null, vault)).toEqual({});
    expect(vault.adapter.read).not.toHaveBeenCalled();
  });

  it("imports only supported settings for the same device after disabling the old plugin", async () => {
    const vault = mockVault({
      [legacy]: "", [config]: '["bigcase-manager-three"]',
      [legacy + "/data.json"]: JSON.stringify({ deviceId: "dev-abc", mine: ["Person A"], source: "readonly", extra: ["skip"] }),
    });
    expect(await loadEditionSettings(null, vault)).toEqual({ deviceId: "dev-abc", mine: ["Person A"], source: "official-rw" });
    vault.adapter.read.mockClear();
    const current = { deviceId: "current" };
    expect(await loadEditionSettings(current, vault)).toBe(current);
    expect(vault.adapter.read).toHaveBeenCalledTimes(1);
    expect(vault.adapter.read).toHaveBeenCalledWith(config);
  });

  it("blocks each kind of file mutation when the old plugin is enabled later, then resumes after disabling it", async () => {
    const files = { [legacy]: "", [config]: "[]" };
    const vault = mockVault(files);
    const adapter = {
      ...vault.adapter, list: vi.fn(), write: vi.fn(), mkdir: vi.fn(), remove: vi.fn(), rename: vi.fn(),
    };
    const port = wrapAdapter(adapter, "test", () => ensureEditionWritable(vault));
    files[config] = '["bigcase-manager-3"]';
    for (const mutate of [
      () => port.write("entry", "value"), () => port.mkdir("dir"),
      () => port.rename!("entry", "next"), () => port.remove!("entry"),
    ]) {
      await expect(mutate()).rejects.toThrow("停用旧版");
    }
    for (const method of [adapter.write, adapter.mkdir, adapter.rename, adapter.remove]) expect(method).not.toHaveBeenCalled();
    files[config] = "[]";
    await port.write("entry", "value");
    expect(adapter.write).toHaveBeenCalledWith("entry", "value");
  });

  it.each(['["bigcase-manager-3","bigcase-manager-three"]', "invalid"])("blocks conflicting or unreadable activation state (%s)", async (state) => {
    const vault = mockVault({ [legacy]: "", [config]: state });
    await expect(loadEditionSettings(null, vault)).rejects.toThrow("停用旧版");
    expect(vault.adapter.read).toHaveBeenCalledTimes(1);
  });
});
