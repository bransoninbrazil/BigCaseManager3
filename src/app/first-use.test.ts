import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { App } from "obsidian";
import { expect, it } from "vitest";
import { createAppDeps } from "./deps";

it("uses the active vault configuration and creates local files only after the first write", async () => {
  const root = await mkdtemp(join(tmpdir(), "bcm-public-"));
  const pathOf = (p: string) => join(root, p);
  const adapter = {
    async list(dir: string) {
      const entries = await readdir(pathOf(dir), { withFileTypes: true });
      const paths = (folder: boolean) => entries.filter((e) => e.isDirectory() === folder).map((e) => dir + "/" + e.name);
      return { files: paths(false), folders: paths(true) };
    },
    read: (p: string) => readFile(pathOf(p), "utf8"),
    write: (p: string, data: string) => writeFile(pathOf(p), data),
    mkdir: async (p: string) => { await mkdir(pathOf(p)); },
    rename: (from: string, to: string) => rename(pathOf(from), pathOf(to)),
    remove: (p: string) => rm(pathOf(p)),
    async stat(p: string) {
      try {
        const info = await stat(pathOf(p));
        return { type: info.isDirectory() ? "folder" : "file", mtime: info.mtimeMs };
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    async exists(p: string) { return await this.stat(p) !== null; },
  };
  const configDir = ".custom-settings";
  const app = { vault: { adapter, configDir, getName: () => "Fresh vault", on() {}, offref() {} } } as unknown as App;
  const open = () => createAppDeps({ app, settings: { deviceId: "test-device" } });
  try {
    await mkdir(pathOf(configDir));
    const config = pathOf(configDir + "/community-plugins.json");
    await writeFile(config, '["bigcase-manager-three","bigcase-manager-2"]');
    const blocked = await open();
    expect(await blocked.store.claimWriter()).toMatchObject({ ok: false, error: { code: "old_plugin_active" } });
    await writeFile(config, '["bigcase-manager-three"]');
    const { store } = await open();
    expect(store.query({ view: "people" }).rows).toEqual([]);
    const sheet = await store.exportExcel();
    expect(sheet.ok).toBe(true);
    if (sheet.ok) expect(await store.previewImport(sheet.value.bytes)).toMatchObject({ ok: true, value: { rows: [] } });
    expect(await readdir(root)).toEqual([configDir]);
    await writeFile(config, '["bigcase-manager-three","bigcase-manager-3"]');
    expect(await store.claimWriter()).toMatchObject({ ok: false, error: { code: "old_plugin_active" } });
    await writeFile(config, '["bigcase-manager-three"]');
    expect(await store.claimWriter()).toMatchObject({ ok: true });
    const rev = () => store.query({ view: "options" }).revision;
    expect(await store.apply({ kind: "people.create", name: "成员甲", expectRevision: rev() })).toMatchObject({ ok: true });
    expect(await store.apply({ kind: "catalog.secondary.create", primary: "工作", name: "分组甲", expectRevision: rev() })).toMatchObject({ ok: true });
    expect(await store.apply({ kind: "case.create", input: { name: "项目甲", primary: "工作", secondary: "分组甲", owners: ["成员甲"] }, expectRevision: rev() })).toMatchObject({ ok: true });
    const reopened = await open();
    expect(reopened.store.query({ view: "people" }).rows.map((p) => p.name)).toEqual(["成员甲"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
