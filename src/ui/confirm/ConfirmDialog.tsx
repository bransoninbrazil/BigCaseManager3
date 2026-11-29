import { useEffect, useRef } from "react";
import type { KeyboardEvent, ReactElement } from "react";

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog(props: ConfirmDialogProps): ReactElement | null {
  const { open, title, body, confirmLabel, danger, onConfirm, onCancel } = props;
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      cancelRef.current?.focus();
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      // 焦点在按钮上时交给按钮自身（默认焦点是「取消」，回车不应误删）
      e.preventDefault();
      onConfirm();
    }
  };

  return (
    <div className="bcm2-layer">
      <div
        className="bcm2-confirm"
        role="dialog"
        aria-modal="true"
        onKeyDown={onKeyDown}
      >
        <p className="bcm2-confirm-title">{title}</p>
        {body !== undefined && body !== "" ? (
          <p className="bcm2-confirm-body">{body}</p>
        ) : null}
        <button
          ref={cancelRef}
          type="button"
          className="bcm2-btn"
          data-role="cancel"
          onClick={onCancel}
        >
          取消
        </button>
        <button
          type="button"
          className="bcm2-btn"
          data-role="confirm"
          data-danger={danger === true ? "true" : undefined}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
