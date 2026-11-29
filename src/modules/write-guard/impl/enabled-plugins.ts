/** Obsidian normally stores an array; some existing vaults use a plugins field. */
export function parseEnabledPlugins(text: string | null): readonly string[] | null {
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    const ids = Array.isArray(parsed) ? parsed :
      parsed && typeof parsed === "object" && "plugins" in parsed ? parsed.plugins : null;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : null;
  } catch {
    return null;
  }
}
