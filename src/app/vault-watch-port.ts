/** 0.0.8 壳层：把 Obsidian vault 文件事件接成 StoreDeps.watchVault（数据层负责 ~400ms 合并后只读 load，不写文件）。 */
export interface VaultEventsLike {
  on(name: "create" | "modify" | "delete", cb: (file: { path: string }) => unknown): unknown;
  on(name: "rename", cb: (file: { path: string }, oldPath: string) => unknown): unknown;
  offref(ref: unknown): void;
}

/** 路径等于监听项或在其目录下才算命中。 */
export function pathHit(paths: readonly string[], p: string): boolean {
  return paths.some((w) => p === w || p.startsWith(`${w}/`));
}

export function createVaultWatchPort(vault: VaultEventsLike): (paths: readonly string[], onChange: () => void) => () => void {
  return (paths, onChange) => {
    const one = (f: { path: string }): void => {
      if (pathHit(paths, f.path)) onChange();
    };
    const refs = [
      vault.on("create", one),
      vault.on("modify", one),
      vault.on("delete", one),
      vault.on("rename", (f: { path: string }, old: string) => {
        if (pathHit(paths, f.path) || pathHit(paths, old)) onChange();
      }),
    ];
    return () => {
      for (const r of refs) vault.offref(r);
    };
  };
}
