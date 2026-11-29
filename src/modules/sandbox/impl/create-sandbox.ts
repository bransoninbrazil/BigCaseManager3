import type { Sandbox } from "../contract";
import type { ErrorCode, SandboxResult } from "../../store/contract";
import type { Repo } from "../../repo/contract";

type SandboxErrorCode = Exclude<ErrorCode, "need_restore_status">;
const KNOWN_CODES: readonly SandboxErrorCode[] = [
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
  "io_failed",
  "parse_failed",
  "safe_write_unavailable",
  "follow_case",
  "unsupported_op",
  "unchanged",
];

function isErrorCode(value: unknown): value is SandboxErrorCode {
  return typeof value === "string" && (KNOWN_CODES as readonly string[]).includes(value);
}

function codeOfThrown(thrown: unknown): SandboxErrorCode {
  if (typeof thrown === "object" && thrown !== null && "code" in thrown) {
    const code = (thrown as { code?: unknown }).code;
    if (isErrorCode(code)) return code;
  }
  return "io_failed";
}

function toSandboxResult(
  result: Awaited<ReturnType<Repo["createSandbox"]>>,
): SandboxResult {
  if (!result.ok) return { ok: false, error: { code: result.code } };
  const value = result.value;
  if (value.archivedRoot !== undefined) {
    return { ok: true, root: value.root, copied: value.copied, archivedRoot: value.archivedRoot };
  }
  return { ok: true, root: value.root, copied: value.copied };
}

export function createSandbox(deps: { repo: Repo }): Sandbox {
  return {
    async create(options) {
      try {
        const result = await deps.repo.createSandbox(options);
        return toSandboxResult(result);
      } catch (thrown) {
        return { ok: false, error: { code: codeOfThrown(thrown) } };
      }
    },
  };
}
