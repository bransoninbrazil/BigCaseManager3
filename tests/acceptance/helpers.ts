import { createMemoryStore } from "../../src/modules/store/testing";
import { bcFiles, NOW_ISO, MINE } from "../fixtures/bc";
import type { SourceKindInput } from "../../src/modules/store/contract";
export async function boot(source: SourceKindInput = "official-ro", extra: Record<string, string> = {}) {
  return await createMemoryStore({ ...bcFiles(), ...extra }, {
    source, vaultName: "TestVault", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: MINE,
  });
}
