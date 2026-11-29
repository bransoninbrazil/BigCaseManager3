import { useState } from "react";
import type { ReactElement } from "react";
import type { TimezonePort } from "../../../modules/timezone/contract";

export interface NextDueFormProps {
  clock: TimezonePort;
  tz: string;
  onOk(dueIso: string): void;
  onCancel(): void;
}

export function NextDueForm(props: NextDueFormProps): ReactElement {
  const { clock, tz, onOk, onCancel } = props;
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ok = (): void => {
    const r = clock.fromLocal(dueDate, dueTime || null, tz);
    if (r.ok) {
      onOk(r.iso);
    } else {
      setError(r.error);
    }
  };

  return (
    <div className="bcm2-nextdue" role="dialog" aria-label="下一环节日期">
      <div className="bcm2-field" data-field="due" data-invalid={error ? "true" : undefined}>
        <span className="bcm2-label">计划完成时间</span>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        <input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
        {error ? <p className="bcm2-field-error">{error}</p> : null}
      </div>
      <footer>
        <button type="button" className="bcm2-btn" data-role="cancel" onClick={onCancel}>取消</button>
        <button type="button" className="bcm2-btn" data-role="ok" disabled={dueDate === ""} onClick={ok}>确定</button>
      </footer>
    </div>
  );
}
