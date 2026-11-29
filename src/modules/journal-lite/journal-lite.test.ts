import { expect, it } from "vitest";
import { FIXTURE_DATE, FIXTURE_PERSON } from "./fixtures";
it("journal-lite 夹具使用固定日期假名", () => { expect(FIXTURE_DATE).toBe("2026-01-05"); expect(FIXTURE_PERSON).toBe("成员甲"); });

import { encodeJournalLine } from "./contract";
import type { TimezonePort } from "../timezone/contract";

const fakeClock: TimezonePort = {
  storageDay: () => "2026-01-06",
  storageIso: () => "2026-01-06T00:30:00+08:00",
} as unknown as TimezonePort;

it("encodeJournalLine 按存储时区分日并输出单行", () => {
  const at = new Date("2026-01-05T16:30:00Z");
  const line = {
    action_id: "a-1",
    base_snapshot: { name: "甲公司事项", generated_at: "2026-01-05T00:00:00+08:00" },
    table: "pending" as const,
    type: "update",
    before: {},
    after: {},
    source: "plugin" as const,
  };
  const out = encodeJournalLine(line, at, 7, fakeClock);
  expect(out.day).toBe("2026-01-06");
  expect(out.path).toBe("actions/2026-01-06.jsonl");
  expect(out.line.endsWith("\n")).toBe(true);
  expect(out.line.split("\n").length).toBe(2);
  const parsed = JSON.parse(out.line) as { seq: number; ts: string };
  expect(parsed.seq).toBe(7);
  expect(parsed.ts.endsWith("+08:00")).toBe(true);
});
