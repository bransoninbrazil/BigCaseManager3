export function dirnameOf(filePath: string): string {
  const idx = filePath.lastIndexOf("/");
  return idx <= 0 ? "" : filePath.slice(0, idx);
}

export function basenameOf(filePath: string): string {
  const idx = filePath.lastIndexOf("/");
  return idx < 0 ? filePath : filePath.slice(idx + 1);
}

export function joinPath(dir: string, name: string): string {
  if (!dir) return name;
  return dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
}

export function tmpPathOf(path: string, seq: number): string {
  return `${path}.tmp-${seq}`;
}

export function bakPathOf(path: string, seq: number): string {
  return `${path}.bak-${seq}`;
}

export function parseSeqSuffix(name: string, base: string, kind: "tmp" | "bak"): number | null {
  const leaf = basenameOf(name);
  const fileBase = basenameOf(base);
  const prefix = `${fileBase}.${kind}-`;
  if (!leaf.startsWith(prefix)) return null;
  const rest = leaf.slice(prefix.length);
  if (!/^\d+$/.test(rest)) return null;
  return Number(rest);
}
