import { useEffect, useState, type DragEvent, type ReactElement, type ReactNode } from "react";
import type { TodayBucket } from "../today-layout";

export const ITEM_DRAG_TYPE = "text/bcm2-item";

export interface TodayCardProps {
  bucket: TodayBucket;
  title: string;
  count: number;
  /** 不给 = 本卡不接收拖放。 */
  onDropItem?(recordId: string): void;
  /** true = 拖到这里时显示拒绝（如「已逾期」或只读）。 */
  dropDenied?: boolean;
  /** 拒收时悬停显示的一行原因；不给则只显示拒收态。 */
  denyHint?: string;
  /** 拒收原因完整句（hint 被截断时悬停可见）；不给则用 denyHint。 */
  denyTitle?: string;
  emptyText?: string;
  children?: ReactNode;
}

export function TodayCard(props: TodayCardProps): ReactElement {
  const { bucket, title, count, onDropItem, dropDenied, denyHint, denyTitle, emptyText, children } = props;
  const [drop, setDrop] = useState<"over" | "deny" | null>(null);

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

  const onDragOver = (e: DragEvent<HTMLElement>): void => {
    if (!Array.from(e.dataTransfer.types).includes(ITEM_DRAG_TYPE)) return;
    if (dropDenied === true || !onDropItem) {
      e.dataTransfer.dropEffect = "none";
      setDrop("deny");
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDrop("over");
  };

  const onDragLeave = (e: DragEvent<HTMLElement>): void => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDrop(null);
  };

  const onDrop = (e: DragEvent<HTMLElement>): void => {
    setDrop(null);
    if (dropDenied === true || !onDropItem) return;
    e.preventDefault();
    const id = e.dataTransfer.getData(ITEM_DRAG_TYPE);
    if (id) onDropItem(id);
  };

  return (
    <section
      className="bcm2-today-card"
      data-bucket={bucket}
      data-drop={drop ?? undefined}
      aria-labelledby={`bcm2-today-${bucket}-title`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="bcm2-today-card-head">
        <h3 className="bcm2-today-card-title" id={`bcm2-today-${bucket}-title`}>
          {title}
        </h3>
        <span className="bcm2-count">{count}</span>
      </header>
      {drop === "deny" && denyHint ? (
        <span className="bcm2-drop-hint" title={denyTitle ?? denyHint}>
          {denyHint}
        </span>
      ) : null}
      <div className="bcm2-today-card-body">
        {count === 0 ? <p className="bcm2-today-empty">{emptyText ?? "暂无"}</p> : children}
      </div>
    </section>
  );
}
