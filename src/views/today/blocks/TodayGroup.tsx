import { useEffect, useState, type DragEvent, type ReactElement, type ReactNode } from "react";
import { groupLabel } from "../today-layout";
import { ITEM_DRAG_TYPE } from "./TodayCard";
import { primaryColorStyle } from "../../shared/color-style";

export interface TodayGroupProps {
  primary: string;
  secondary: string;
  colorKey: string;
  count: number;
  onDropItem?(recordId: string): void;
  dropDenied?: boolean;
  /** 拒收时悬停显示的一行原因；不给则只显示拒收态。 */
  denyHint?: string;
  /** 拒收原因完整句（hint 被截断时悬停可见）；不给则用 denyHint。 */
  denyTitle?: string;
  children?: ReactNode;
}

export function TodayGroup(props: TodayGroupProps): ReactElement {
  const { primary, secondary, colorKey, count, onDropItem, dropDenied, denyHint, denyTitle, children } = props;
  const [drop, setDrop] = useState<"over" | "deny" | null>(null);

  useEffect(() => {
    if (dropDenied !== true) setDrop((d) => (d === "deny" ? null : d));
  }, [dropDenied]);

  useEffect(() => {
    if (drop === null) return;
    const clear = (): void => setDrop(null);
    document.addEventListener("dragend", clear, true);
    document.addEventListener("drop", clear, true);
    return () => {
      document.removeEventListener("dragend", clear, true);
      document.removeEventListener("drop", clear, true);
    };
  }, [drop]);

  function onDragOver(e: DragEvent<HTMLElement>): void {
    if (!Array.from(e.dataTransfer.types).includes(ITEM_DRAG_TYPE)) return;
    e.stopPropagation();
    if (dropDenied === true || !onDropItem) {
      e.dataTransfer.dropEffect = "none";
      setDrop("deny");
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDrop("over");
  }

  function onDragLeave(e: DragEvent<HTMLElement>): void {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDrop(null);
  }

  function onDrop(e: DragEvent<HTMLElement>): void {
    e.stopPropagation();
    setDrop(null);
    if (dropDenied === true || !onDropItem) return;
    e.preventDefault();
    const id = e.dataTransfer.getData(ITEM_DRAG_TYPE);
    if (id) onDropItem(id);
  }

  return (
    <section
      className="bcm2-today-group"
      data-primary={primary}
      data-secondary={secondary}
      data-drop={drop ?? undefined}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      {...(primaryColorStyle(colorKey) ?? {})}
    >
      <header className="bcm2-today-group-head">
        <i className="bcm2-bar" />
        <span className="bcm2-today-group-name">{groupLabel(primary, secondary)}</span>
        <span className="bcm2-count">{count}</span>
      </header>
      {drop === "deny" && denyHint ? (
        <span className="bcm2-drop-hint" title={denyTitle ?? denyHint}>
          {denyHint}
        </span>
      ) : null}
      <div className="bcm2-rows">{children}</div>
    </section>
  );
}
