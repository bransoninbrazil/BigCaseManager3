import type { ReactElement } from "react";

export interface ErrorPanelProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorPanel({ message, onRetry }: ErrorPanelProps): ReactElement {
  return (
    <section className="bcm2-error-panel" role="alert">
      <h2>出错了</h2>
      <p className="bcm2-error-text">{message}</p>
      <button className="bcm2-error-retry" onClick={onRetry}>
        重新加载
      </button>
    </section>
  );
}
