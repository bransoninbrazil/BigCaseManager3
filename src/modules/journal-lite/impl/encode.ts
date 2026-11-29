import type { EncodeJournalLine } from "../contract";

export const encodeJournalLine: EncodeJournalLine = (line, at, seq, clock) => {
  const day = clock.storageDay(at);
  const payload = { ...line, seq, ts: clock.storageIso(at) };
  return { day, path: `actions/${day}.jsonl`, line: JSON.stringify(payload) + "\n" };
};
