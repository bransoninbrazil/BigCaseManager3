import { useState, type ReactElement } from "react";
import { blockImeNavKey } from "../../../vendor/inline-edit";

export interface NewOptionProps {
  kind: "secondary" | "case" | "abbr";
  disabled: boolean;
  title?: string;
  onOk(name: string): void;
}

export function NewOption(props: NewOptionProps): ReactElement {
  const { kind, disabled, title, onOk } = props;
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        className="bcm2-new-trigger"
        data-role="new-option"
        disabled={disabled}
        title={title}
        onClick={() => setOpen(true)}
      >
        ＋新建…
      </button>
    );
  }
  const commit = (): void => {
    const name = value.trim();
    if (!name) return;
    onOk(name);
    setValue("");
    setOpen(false);
  };
  return (
    <span className="bcm2-new" data-kind={kind}>
      <input
        value={value}
        autoFocus
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (blockImeNavKey(e)) return;
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <button type="button" data-role="ok" onClick={commit}>
        确定
      </button>
      <button
        type="button"
        data-role="cancel"
        onClick={() => {
          setValue("");
          setOpen(false);
        }}
      >
        取消
      </button>
    </span>
  );
}
