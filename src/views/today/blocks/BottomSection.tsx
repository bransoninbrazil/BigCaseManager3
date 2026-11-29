import { useId, type ReactElement, type ReactNode } from "react";

export interface BottomSectionProps {
  title: string;
  count: number;
  collapsed: boolean;
  onToggle(): void;
  children?: ReactNode;
}

export function BottomSection(props: BottomSectionProps): ReactElement {
  const { title, count, collapsed, onToggle, children } = props;
  const base = useId();
  const btnId = `${base}-btn`;
  const bodyId = `${base}-body`;

  return (
    <section className="bcm2-today-bottom" data-collapsed={collapsed ? "true" : "false"}>
      <h3 className="bcm2-today-bottom-head">
        <button
          type="button"
          id={btnId}
          className="bcm2-today-bottom-toggle"
          aria-expanded={collapsed ? "false" : "true"}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          <span className="bcm2-today-bottom-title">{title}</span>
          <span className="bcm2-count">{count}</span>
        </button>
      </h3>
      <div
        className="bcm2-today-bottom-body"
        id={bodyId}
        role="region"
        aria-labelledby={btnId}
        hidden={collapsed}
      >
        {children}
      </div>
    </section>
  );
}
