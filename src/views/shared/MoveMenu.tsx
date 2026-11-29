import { useEffect, useRef, useState, type ReactElement } from "react";
import { writeControlProps } from "./services";
import { useMenuKeys } from "./menu-keys";

export interface MoveMenuProps {
  label: string;
  writable: boolean;
  canUp: boolean;
  canDown: boolean;
  onMove(dir: -1 | 1): void;
}

export function MoveMenu(p: MoveMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useMenuKeys(menuRef, open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: PointerEvent): void => {
      const root = rootRef.current;
      if (root && e.target instanceof Node && root.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const upWrite = writeControlProps(p.writable);
  const downWrite = writeControlProps(p.writable);

  return (
    <span className="bcm2-move-menu" ref={rootRef}>
      <button
        type="button"
        className="bcm2-icon"
        data-role="more"
        aria-haspopup="menu"
        aria-expanded={open ? "true" : "false"}
        aria-label={`更多：${p.label}`}
        onClick={() => setOpen((o) => !o)}
      />
      {open ? (
        <div className="bcm2-menu" role="menu" data-state="open" ref={menuRef}>
          <button
            type="button"
            className="bcm2-menu-item"
            role="menuitem"
            data-role="move-up"
            {...upWrite}
            disabled={upWrite.disabled || !p.canUp}
            onClick={() => {
              p.onMove(-1);
              setOpen(false);
            }}
          >
            上移
          </button>
          <button
            type="button"
            className="bcm2-menu-item"
            role="menuitem"
            data-role="move-down"
            {...downWrite}
            disabled={downWrite.disabled || !p.canDown}
            onClick={() => {
              p.onMove(1);
              setOpen(false);
            }}
          >
            下移
          </button>
        </div>
      ) : null}
    </span>
  );
}
