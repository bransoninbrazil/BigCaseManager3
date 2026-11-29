import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { isImeKey } from "../../vendor/inline-edit";

export interface CellOption {
  value: string;
  label: string;
}

export interface CellOptionsProps {
  options: readonly CellOption[];
  selected: readonly string[];
  multi: boolean;
  onPick(value: string): void;
  /** 有 = 顶部显示新建输入框，placeholder 用它（如「新建二级」）。 */
  newLabel?: string;
  /** 有 = 新建被挡（如「先选二级」），回车只显示此提示不调 onCreate。 */
  createBlocked?: string | null;
  /** 新建；返回 null 成功，否则错误文案。 */
  onCreate?(name: string): Promise<string | null>;
}

export function CellOptions(p: CellOptionsProps): ReactElement {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const composing = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (p.newLabel !== undefined) {
      inputRef.current?.focus();
    }
  }, [p.newLabel]);

  const onKeyDown = async (e: KeyboardEvent<HTMLInputElement>): Promise<void> => {
    if (isImeKey(e, composing.current)) return;
    if (e.key !== "Enter") return;
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return;
    if (p.createBlocked !== undefined && p.createBlocked !== null) {
      setMsg(p.createBlocked);
      return;
    }
    const existing = p.options.find((o) => o.label === trimmed);
    if (existing !== undefined) {
      p.onPick(existing.value);
      return;
    }
    setBusy(true);
    const err = (await p.onCreate?.(trimmed)) ?? null;
    setBusy(false);
    if (err !== null) {
      setMsg(err);
    } else {
      setName("");
    }
  };

  return (
    <div className="bcm2-xl-pick">
      {p.newLabel !== undefined ? (
        <input
          ref={inputRef}
          className="bcm2-xl-new"
          type="text"
          placeholder={p.newLabel}
          aria-label={p.newLabel}
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={(e) => {
            void onKeyDown(e);
          }}
        />
      ) : null}
      {msg !== null ? (
        <p className="bcm2-xl-pop-msg" role="alert">
          {msg}
        </p>
      ) : null}
      <ul
        className="bcm2-xl-options"
        role="listbox"
        aria-multiselectable={p.multi ? "true" : undefined}
      >
        {p.options.length === 0 ? (
          <li className="bcm2-xl-options-empty">无可选项</li>
        ) : (
          p.options.map((o) => (
            <li
              key={o.value}
              role="option"
              aria-selected={p.selected.includes(o.value) ? "true" : "false"}
              data-value={o.value}
            >
              <button type="button" className="bcm2-xl-option" onClick={() => p.onPick(o.value)}>
                {o.label === "" ? "（空）" : o.label}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
