import type { ReactElement } from "react";
export interface DoneDotProps {
  pressed: boolean;
  disabled?: boolean;
  title?: string;
  busy?: boolean;
  onClick(): void;
}

export function DoneDot({ pressed, disabled, title, busy, onClick }: DoneDotProps): ReactElement {
  return (
    <button
      type="button"
      className="bcm2-dot"
      aria-pressed={pressed}
      aria-label="完成"
      disabled={disabled}
      title={title}
      data-busy={busy ? "" : undefined}
      onClick={onClick}
    />
  );
}
