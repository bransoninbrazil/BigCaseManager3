import type { Catalog, CatalogStore } from "../contract";
import type { CatalogNode } from "../../schema/contract";
import { DEFAULT_PRIMARIES, PRIMARY_CODES } from "../constants";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseJson(text: string | null | undefined): unknown {
  if (typeof text !== "string" || text.trim() === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function readPrimaries(text: string | null): Record<string, readonly string[]> {
  const data = parseJson(text);
  const out: Record<string, readonly string[]> = {};
  if (!isRecord(data) || !isRecord(data.primaries)) return out;
  for (const key of Object.keys(data.primaries)) {
    const v = data.primaries[key];
    if (!Array.isArray(v)) continue;
    const list: string[] = [];
    for (const x of v) {
      if (typeof x === "string") list.push(x);
    }
    out[key] = list;
  }
  return out;
}

function buildNodes(filePrimaries: Record<string, readonly string[]>): CatalogNode[] {
  const order: string[] = [...DEFAULT_PRIMARIES];
  for (const key of Object.keys(filePrimaries)) {
    if (!order.includes(key)) order.push(key);
  }
  return order.map((primary) => ({
    primary,
    code: PRIMARY_CODES[primary] ?? "",
    secondaries: filePrimaries[primary] ?? [],
  }));
}

function readAbbrs(text: string | null | undefined): readonly { caseId: string | null; name: string }[] {
  const data = parseJson(text);
  if (!isRecord(data)) return [];
  if (data.schema !== "bigcase-catalog/v1") return [];
  const keys = Object.keys(data);
  for (const k of keys) {
    if (k !== "schema" && k !== "seq" && k !== "abbrs" && k !== "hiddenAbbrs") return [];
  }
  const abbrs = data.abbrs;
  const hidden = data.hiddenAbbrs;
  if (!Array.isArray(abbrs) || !Array.isArray(hidden)) return [];
  const out: { caseId: string | null; name: string }[] = [];
  for (const entry of abbrs) {
    if (!isRecord(entry)) return [];
    const ek = Object.keys(entry);
    for (const k of ek) {
      if (k !== "caseId" && k !== "name") return [];
    }
    const caseId = entry.caseId;
    if (caseId !== null && typeof caseId !== "string") return [];
    if (typeof entry.name !== "string") return [];
    out.push({ caseId, name: entry.name });
  }
  for (const entry of hidden) {
    if (!isRecord(entry)) return [];
    const ek = Object.keys(entry);
    for (const k of ek) {
      if (k !== "caseId" && k !== "name") return [];
    }
    const caseId = entry.caseId;
    if (caseId !== null && typeof caseId !== "string") return [];
    if (typeof entry.name !== "string") return [];
  }
  return out;
}

export function createCatalogStore(categoriesText: string | null, catalogText?: string | null): CatalogStore {
  return {
    read(): Catalog {
      const filePrimaries = readPrimaries(categoriesText);
      return {
        nodes: buildNodes(filePrimaries),
        abbrs: readAbbrs(catalogText),
      };
    },
  };
}
