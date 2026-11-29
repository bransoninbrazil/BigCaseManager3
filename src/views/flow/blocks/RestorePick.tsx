import type { ReactElement } from "react";
export interface RestorePickProps {
  choices: readonly string[];
  onPick(value: string): void;
  onCancel(): void;
}

export function RestorePick({ choices, onPick, onCancel }: RestorePickProps): ReactElement {
  return (
    <div className="bcm2-restore-pick" role="dialog">
      <p>请选择恢复后的状态</p>
      {choices.map((c) => (
        <button key={c} type="button" data-value={c} onClick={() => onPick(c)}>
          {c}
        </button>
      ))}
      <button type="button" className="bcm2-restore-cancel" onClick={onCancel}>
        取消
      </button>
    </div>
  );
}
