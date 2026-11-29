import type { ReadSeq } from "../../safe-write/contract";
/** 审合时改（A）：seq 口径只此一份（JSON 顶层 seq；jsonl 取末行；坏/非正整数 → null）。load 与 safe-write v2 注入共用。 */
function jsonSeq(text: string): number | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const seq = (parsed as { seq?: unknown }).seq;
    return typeof seq === "number" && Number.isInteger(seq) && seq >= 1 ? seq : null;
  } catch {
    return null;
  }
}
const SIDE_NO_SEQ = /(?:^|\/)(plugin-status|tables-merge|people-local)\.json$/;
export const readSeqOf: ReadSeq = (path, text) => {
  if (!path.endsWith(".jsonl")) {
    const seq = jsonSeq(text);
    if (seq !== null) return seq;
    // 5.0.4 遗留侧车没有 seq：第一次经 safe-write 写入时视为 1，避免「已存在但 expectSeq=null」冲突。
    if (SIDE_NO_SEQ.test(path) && text.trim() !== "") return 1;
    return null;
  }
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const last = lines[lines.length - 1];
  return last === undefined ? null : jsonSeq(last);
};
export function toRepoCode(thrown: unknown): "seq_conflict" | "io_failed" | "safe_write_unavailable" | "sandbox_exists" {
  const code = typeof thrown === "object" && thrown !== null ? (thrown as { code?: unknown }).code : undefined;
  if (code === "seq_conflict" || code === "io_failed" || code === "safe_write_unavailable" || code === "sandbox_exists") {
    return code;
  }
  return "io_failed";
}
