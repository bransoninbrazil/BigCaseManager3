import type { ReactElement } from "react";
export interface ToastProps {
  kind: "done" | "deleted" | "error";
  text: string;
  undo?: () => void;
  onUndo?(): void;
  leaving?: boolean;
}

export function Toast({ kind, text, undo, onUndo, leaving }: ToastProps): ReactElement {
  return (
    <div className="bcm2-toast" role="status" data-kind={kind} data-state={leaving ? "leaving" : undefined}>
      <span>{text}</span>
      {undo ? (
        <button type="button" className="bcm2-toast-undo" onClick={onUndo}>
          撤销
        </button>
      ) : null}
    </div>
  );
}
