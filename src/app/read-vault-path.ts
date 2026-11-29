/** 手机端 adapter 无 getBasePath 时返回空串，让插件照常加载。 */
export function readVaultPath(app: unknown): string | null {
  try {
    const adapter = (app as any)?.vault?.adapter;
    const fn = adapter?.getBasePath;
    if (typeof fn !== "function") return "";
    const base = fn.call(adapter);
    return typeof base === "string" ? base : null;
  } catch {
    return null;
  }
}
