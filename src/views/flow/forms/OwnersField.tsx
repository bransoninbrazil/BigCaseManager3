import type { ReactElement } from "react";

export interface OwnersFieldProps {
  value: string;
  error: string | null;
  onChange(value: string): void;
}

export function OwnersField(props: OwnersFieldProps): ReactElement {
  const { value, error, onChange } = props;
  return (
    <div className="bcm2-field" data-field="owners" data-invalid={error ? "true" : undefined}>
      <span className="bcm2-label">负责人</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} />
      {error ? <p className="bcm2-field-error">{error}</p> : null}
    </div>
  );
}
