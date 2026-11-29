import { createElement, useEffect, useState, type ComponentType, type ReactElement } from "react";
import { useServices } from "./services";

export const LAZY_LOADING_TEXT = "正在加载…";

export interface LazyViewProps<P extends object> {
  /** 读按需块，返回组件；失败 reject。同一个 load 引用不变时只读一次（「重试」再读）。 */
  load(): Promise<ComponentType<P>>;
  props: P;
  /** 加载失败时给人看的一句话（不含路径）。 */
  errorText: string;
  loadingText?: string;
}

type LazyState<P> = { kind: "loading" } | { kind: "ready"; C: ComponentType<P> } | { kind: "error" };

/** 0.0.8：按需块视图（如 Excel 表格）。加载中短提示；失败 data-kind=error，给「重试」「回到列表」。 */
export function LazyView<P extends object>(p: LazyViewProps<P>): ReactElement {
  const { go } = useServices();
  const [state, setState] = useState<LazyState<P>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { load } = p;

  useEffect(() => {
    let alive = true;
    setState({ kind: "loading" });
    load().then(
      (C) => {
        if (alive) setState({ kind: "ready", C });
      },
      () => {
        if (alive) setState({ kind: "error" });
      },
    );
    return () => {
      alive = false;
    };
  }, [load, attempt]);

  if (state.kind === "ready") return createElement(state.C, p.props);
  if (state.kind === "loading") {
    return (
      <p className="bcm2-lazy" data-state="loading" role="status">
        {p.loadingText ?? LAZY_LOADING_TEXT}
      </p>
    );
  }
  return (
    <div className="bcm2-lazy" data-state="error">
      <p className="bcm2-lazy-msg" data-kind="error" role="alert">
        {p.errorText}
      </p>
      <button type="button" className="bcm2-btn" data-role="retry" onClick={() => setAttempt((n) => n + 1)}>
        重试
      </button>
      <button type="button" className="bcm2-btn" data-role="to-list" onClick={() => go({ view: "flow" })}>
        回到列表
      </button>
    </div>
  );
}
