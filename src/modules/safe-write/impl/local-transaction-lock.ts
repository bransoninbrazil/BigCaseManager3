import type { FilePort } from "./types";

// Legacy runtimes without Web Locks share the guard across adapter instances and plugin reloads in this realm.
const registryKey = Symbol.for("bigcase-manager-3.transaction-locks");
type LockRegistry = Map<string | FilePort, Set<string>>;
const shared = globalThis as typeof globalThis & { [registryKey]?: LockRegistry };

export async function withLocalTransactionLock<T>(files: FilePort, path: string, run: () => Promise<T>): Promise<T> {
  const conflict = { code: "seq_conflict", message: "锁已被占用" };
  const scope = files.transactionLockScope;
  if (scope !== undefined && globalThis.navigator?.locks) {
    const name = "bigcase-manager-3:" + JSON.stringify([scope, path]);
    return globalThis.navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (!lock) throw conflict;
      return run();
    });
  }

  const registry = shared[registryKey] ??= new Map();
  const key = scope ?? files;
  const paths = registry.get(key) ?? new Set<string>();
  if (paths.has(path)) throw conflict;
  paths.add(path);
  registry.set(key, paths);
  try {
    return await run();
  } finally {
    paths.delete(path);
    if (paths.size === 0) registry.delete(key);
  }
}
