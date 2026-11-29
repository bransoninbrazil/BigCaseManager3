import { useEffect, useRef } from "react";
import type { ReactElement } from "react";
import { writeControlProps } from "../../shared/services";
import { useMenuKeys } from "../../shared/menu-keys";

export interface RowMenuProps {
  urgent: boolean;
  writable: boolean;
  onUrgent(): void;
  onDefer(): void;
  onArchive(): void;
  onComplete(): void;
  onCancel(): void;
  onClose(): void;
  onMoveUp?(): void;
  onMoveDown?(): void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

export function RowMenu(props: RowMenuProps): ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null);
  useMenuKeys(rootRef, true, props.onClose);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") {
        props.onClose();
      }
    };
    const onPointerDown = (ev: PointerEvent): void => {
      const root = rootRef.current;
      const target = ev.target;
      if (root !== null && target instanceof Node && root.contains(target)) {
        return;
      }
      props.onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [props]);

  const write = writeControlProps(props.writable);

  return (
    <div className="bcm2-menu" role="menu" data-state="open" ref={rootRef}>
      {(props.onMoveUp !== undefined || props.onMoveDown !== undefined) && (
        <>
          <button
            type="button"
            className="bcm2-menu-item"
            role="menuitem"
            data-role="move-up"
            {...write}
            disabled={write.disabled || props.canMoveUp === false}
            onClick={() => {
              props.onMoveUp?.();
              props.onClose();
            }}
          >
            上移
          </button>
          <button
            type="button"
            className="bcm2-menu-item"
            role="menuitem"
            data-role="move-down"
            {...write}
            disabled={write.disabled || props.canMoveDown === false}
            onClick={() => {
              props.onMoveDown?.();
              props.onClose();
            }}
          >
            下移
          </button>
        </>
      )}
      <button
        type="button"
        className="bcm2-menu-item"
        role="menuitem"
        data-role="urgent"
        {...write}
        onClick={() => {
          props.onUrgent();
          props.onClose();
        }}
      >
        {props.urgent ? "取消急" : "标为急"}
      </button>
      <button
        type="button"
        className="bcm2-menu-item"
        role="menuitem"
        data-role="defer"
        {...writeControlProps(props.writable)}
        onClick={() => {
          props.onDefer();
        }}
      >
        延期
      </button>
      <button
        type="button"
        className="bcm2-menu-item"
        role="menuitem"
        data-role="archive"
        {...writeControlProps(props.writable)}
        onClick={() => {
          props.onArchive();
          props.onClose();
        }}
      >
        归档
      </button>
      <button
        type="button"
        className="bcm2-menu-item"
        role="menuitem"
        data-role="complete"
        {...writeControlProps(props.writable)}
        onClick={() => {
          props.onComplete();
          props.onClose();
        }}
      >
        整体完成
      </button>
      <hr className="bcm2-menu-sep" />
      <button
        type="button"
        className="bcm2-menu-item"
        role="menuitem"
        data-role="cancel"
        data-danger="true"
        {...writeControlProps(props.writable)}
        onClick={() => {
          props.onCancel();
          props.onClose();
        }}
      >
        取消
      </button>
    </div>
  );
}
