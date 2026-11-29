import type { ReactElement } from "react";
import type { Store } from "../modules/store/contract";
import { forcedReadonlyText, GO_CHECK_LABEL } from "./source-kinds";

export interface ReadonlyReasonBarProps {
  store: Store;
  errorText(e: { code: string }): string;
  onGoCheck(): void;
}

export function ReadonlyReasonBar(p: ReadonlyReasonBarProps): ReactElement | null {
  const s = p.store.source();
  if (!(s.forceReadonly === true || s.reason === "needs_repair")) return null;
  return (
    <div className="bcm2-readonly-reason" role="status" data-code="needs_repair">
      <span className="bcm2-readonly-reason-text">{forcedReadonlyText(p.errorText({ code: "needs_repair" }))}</span>
      <button type="button" className="bcm2-btn" data-role="go-check" onClick={p.onGoCheck}>{GO_CHECK_LABEL}</button>
    </div>
  );
}
