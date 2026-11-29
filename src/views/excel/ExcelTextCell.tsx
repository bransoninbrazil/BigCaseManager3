import { useEffect, useRef, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { isImeKey, useCellEditSession } from "../../vendor/inline-edit";
import type { ExcelCol } from "./excel-port";
import type { ExcelFreeze } from "./excel-columns";

export type CellNav = "next" | "prev" | "down";

export interface ExcelTextCellProps {
  col: ExcelCol;
  /** 冻结档（同表头 data-freeze）；null/缺省不写属性。 */
  freeze?: ExcelFreeze;
  value: string;
  multiline: boolean;
  /** 值为空时淡灰只读参考（跟进频率）。 */
  hint: string | null;
  editing: boolean;
  writable: boolean;
  /** 写入失败/数据层校验错（格内底部红小字）。 */
  error: string | null;
  validate?: (v: string) => string | null;
  onStart(): void;
  onExit(): void;
  onCommit(v: string): void;
  onNav(dir: CellNav): void;
  /** 行状态（保存中/失败+重试），放在格内右侧（具体工作格）。 */
  extra?: ReactNode;
}

export function ExcelTextCell(p: ExcelTextCellProps): ReactElement {
  const session = useCellEditSession({
    initial: p.value,
    multiline: p.multiline,
    ...(p.validate ? { validate: p.validate } : {}),
    onCommit: (v: string) => p.onCommit(v),
  });

  const ref = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const composing = useRef(false);
  /** Esc / Tab / Enter 已处理离开：随后（卸载或移焦）的 blur 不再提交。 */
  const done = useRef(false);

  useEffect(() => {
    if (p.editing && !session.editing) {
      done.current = false;
      session.start(p.value);
    }
    if (!p.editing && session.editing) session.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync start/cancel only when p.editing changes; session.editing must not loop this effect
  }, [p.editing]);

  // 设计师 0.0.7 实测：Enter/Tab 移到下一格后写入立即失败，表格已把 editing 收回（p.editing=false），
  // 但本格 session.start 晚一帧才让 session.editing=true，旧代码此时仍抢焦点，随后输入框卸载、焦点落到 body。
  // 只在父层仍要求编辑时才聚焦。
  useEffect(() => {
    if (session.editing && p.editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [session.editing, p.editing]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    if (isImeKey(e, composing.current)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      done.current = true;
      session.cancel();
      p.onExit();
      return;
    }
    if (e.key === "Tab" || e.key === "Enter") {
      if (p.multiline && e.key === "Enter" && e.shiftKey) return;
      e.preventDefault();
      const msg = p.validate ? p.validate(session.draft) : null;
      if (msg) {
        void session.commit();
        return;
      }
      done.current = true;
      void session.commit();
      p.onNav(e.key === "Tab" ? (e.shiftKey ? "prev" : "next") : "down");
    }
  };

  const onBlur = (): void => {
    if (done.current) return;
    void session.commit().then(() => {
      const msg = p.validate ? p.validate(session.draft) : null;
      if (!msg) p.onExit();
    });
  };

  const invalid = session.invalid ?? p.error;

  return (
    <td
      className="bcm2-xl-cell"
      data-col={p.col}
      data-freeze={p.freeze ?? undefined}
      data-editing={session.editing ? "true" : undefined}
      data-invalid={invalid ? "true" : undefined}
      tabIndex={-1}
      onDoubleClick={() => {
        if (p.writable) p.onStart();
      }}
      onKeyDown={(e) => {
        if (!session.editing && e.key === "Enter" && p.writable) {
          e.preventDefault();
          p.onStart();
        }
      }}
    >
      {session.editing ? (
        p.multiline ? (
          <textarea
            ref={ref as React.RefObject<HTMLTextAreaElement>}
            className="bcm2-xl-input"
            rows={3}
            value={session.draft}
            onChange={(e) => session.setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            aria-label={p.col}
          />
        ) : (
          <input
            ref={ref as React.RefObject<HTMLInputElement>}
            type="text"
            className="bcm2-xl-input"
            value={session.draft}
            onChange={(e) => session.setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            aria-label={p.col}
          />
        )
      ) : p.value ? (
        <span className="bcm2-xl-text" title={p.multiline ? p.value : undefined}>
          {p.value}
        </span>
      ) : p.hint ? (
        <span className="bcm2-xl-hint" title="跟进频率（只读参考）">
          {p.hint}
        </span>
      ) : null}
      {p.extra ?? null}
      {invalid ? (
        <p className="bcm2-xl-cell-error" role="alert">
          {invalid}
        </p>
      ) : null}
    </td>
  );
}
