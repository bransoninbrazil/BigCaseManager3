import { describe, it, expect } from "vitest";
import { errorText, errorKind } from "./codes-zh";
import type { ErrorCode } from "../../modules/store/contract";

const CODES: ErrorCode[] = [
  "read_only_source",
  "sandbox_missing",
  "sandbox_exists",
  "not_writer",
  "lease_conflict",
  "old_plugin_active",
  "seq_conflict",
  "validation_failed",
  "case_required",
  "owner_required",
  "due_required",
  "invalid_secondary",
  "invalid_primary",
  "name_taken",
  "not_found",
  "need_restore_status",
  "io_failed",
  "parse_failed",
  "safe_write_unavailable",
  "follow_case",
  "unsupported_op",
  "unchanged",
];

describe("codes-zh", () => {
  it("每个码都有非空中文", () => {
    for (const c of CODES) {
      const t = errorText({ code: c } as never);
      expect(t.length).toBeGreaterThan(0);
    }
  });
  it("kind 分类", () => {
    expect(errorKind("follow_case")).toBe("notice");
    expect(errorKind("unchanged")).toBe("silent");
    expect(errorKind("seq_conflict")).toBe("error");
  });
  it("seq_conflict 文案精确", () => {
    expect(errorText({ code: "seq_conflict" })).toBe("数据刚被改过，请刷新再做");
  });
  it("journal_failed 文案精确", () => {
    expect(errorText({ code: "journal_failed" })).toBe("已保存，日志未记上");
  });
});
