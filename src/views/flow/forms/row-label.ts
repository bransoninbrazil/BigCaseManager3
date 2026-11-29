import type { FlowResult } from "../../../modules/store/contract";

export function rowLabelOf(result: FlowResult, recordId: string): string {
  for (const row of result.rows) {
    if (row.recordId === recordId) return row.work || row.short || recordId;
  }
  return recordId;
}
