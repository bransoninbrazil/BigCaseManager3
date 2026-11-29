import type { CSSProperties, ReactElement } from "react";

export interface ConfirmProps {
  kind: string;
  title: string;
  text?: string;
  cancelText: string;
  okText: string;
  onCancel(): void;
  onOk(): void;
  /** 0.0.7：挂 layer 时由调用方给定位变量（--bcm2-anchor-y 等）；缺省不写。 */
  style?: CSSProperties;
}

export function Confirm(props: ConfirmProps): ReactElement {
  const { kind, title, text, cancelText, okText, onCancel, onOk, style } = props;
  return (
    <div className="bcm2-confirm" role="alertdialog" data-kind={kind} style={style}>
      <p>
        <b>{title}</b>
      </p>
      {text ? <p>{text}</p> : null}
      <button type="button" data-role="cancel" onClick={onCancel}>
        {cancelText}
      </button>
      <button type="button" data-role="ok" onClick={onOk}>
        {okText}
      </button>
    </div>
  );
}
