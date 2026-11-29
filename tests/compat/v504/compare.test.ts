/** 0.1.0 新旧对照：脱敏夹具 + 5.0.4 / 6ad49fb；只读，哈希不变。 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createMemoryStore } from "../../../src/modules/store/testing";
import { hashTree } from "../../../src/modules/safe-write/testing";
import { bcFiles, NOW_ISO, MINE, ROOT } from "../../fixtures/bc";
import { collectNew } from "./compare-010-new";
import type { CompareSnap } from "./compare-010-types";
import { diffSnaps, renderReport, writeReport } from "./compare-010-run";
import { sameHash, V504_RELEASE_SHA256 } from "./compare-010-types";

const reference = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url), "utf8")) as {
  releaseSha256: string; fixtureSha256: string; snapshot: CompareSnap;
};

describe("compare-010 脱敏夹具对照", () => {
  it("只读采集与 5.0.4 发行版快照对照，文件哈希不变", async () => {
    expect(reference.releaseSha256).toBe(V504_RELEASE_SHA256);
    const old = reference.snapshot;
    const init = bcFiles();
    expect(createHash("sha256").update(JSON.stringify(init)).digest("hex")).toBe(reference.fixtureSha256);
    const beforeFiles = { ...init };
    const { store, files } = await createMemoryStore(beforeFiles, {
      source: "readonly",
      vaultName: "Compatibility test",
      deviceId: "dev-test",
      nowIso: NOW_ISO,
      displayTimeZone: "America/Sao_Paulo",
      mine: MINE,
    });
    const hashesBefore = await hashTree(files, ROOT);
    store.inspectData();
    const neu = await collectNew(store, files, ROOT, hashesBefore);
    const hashesAfter = await hashTree(files, ROOT);
    expect(sameHash(hashesBefore, hashesAfter)).toBe(true);
    expect(sameHash(neu.hashesBefore, neu.hashesAfter)).toBe(true);
    expect(sameHash(old.hashesBefore, old.hashesAfter)).toBe(true);
    expect(old.writes).toEqual([]);
    expect(old.role).toBe("readonly");

    const diffs = diffSnaps(old, neu);
    const hashesUnchanged = sameHash(hashesBefore, hashesAfter) && old.writes.length === 0;
    if (process.env.BCM_COMPARE_REPORT) {
      writeReport(process.env.BCM_COMPARE_REPORT, renderReport({
        data: "tests/fixtures/bc.ts", old, neu, diffs, hashesUnchanged, oldRole: old.role,
      }));
    }

    const unexpected = diffs.filter((d) => d.action === "需修");
    expect(unexpected, unexpected.map((d) => d.item).join("; ")).toEqual([]);
  });
});
