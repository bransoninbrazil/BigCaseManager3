import { Component, StrictMode, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

export function chooseViewMount(containerEl: HTMLElement, contentEl: HTMLElement | null | undefined): HTMLElement {
  const nodes = containerEl.children;
  if (nodes.length >= 2 && nodes[1] instanceof HTMLElement) return nodes[1];
  if (contentEl) return contentEl;
  return containerEl;
}

export function resolveViewMountElement(containerEl: HTMLElement, contentEl: HTMLElement | null | undefined): HTMLElement {
  return chooseViewMount(containerEl, contentEl);
}

export function paneErrorText(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return "未知错误";
}

export function decidePluginLoad(vaultPath: string | null): { load: boolean; notice: string | null } {
  if (vaultPath === null) return { load: false, notice: "无法读取当前库路径，插件未启用。" };
  return { load: true, notice: null };
}

type BoundaryProps = { children?: ReactNode; title?: string };
type BoundaryState = { message: string | null };

export class PaneErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { message: null };
  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { message: paneErrorText(error) };
  }
  override render(): ReactNode {
    if (this.state.message === null) return this.props.children;
    return (
      <div className="ps-pane-error" role="alert">
        <h2>{this.props.title ?? "界面没有画出来"}</h2>
        <p>{this.state.message}</p>
      </div>
    );
  }
}

function ensureStyle(styleId: string, styleText: string): void {
  let el = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = styleId;
    document.head.appendChild(el);
  }
  if (el.textContent !== styleText) el.textContent = styleText;
}

export type MountOptions = { styleText?: string; styleId?: string };

export function mountReact(host: HTMLElement, element: ReactElement, opts: MountOptions = {}): { unmount(): void } {
  if (opts.styleText) ensureStyle(opts.styleId ?? "ps-style", opts.styleText);
  const root: Root = createRoot(host);
  root.render(<StrictMode><PaneErrorBoundary>{element}</PaneErrorBoundary></StrictMode>);
  return { unmount() { root.unmount(); } };
}

export function showPaneError(mountEl: HTMLElement, error: unknown, opts: { title?: string; className?: string } = {}): void {
  mountEl.replaceChildren();
  mountEl.classList.add(opts.className ?? "ps-view");
  const panel = document.createElement("div");
  panel.className = "ps-pane-error";
  panel.setAttribute("role", "alert");
  const h2 = document.createElement("h2");
  h2.textContent = opts.title ?? "界面没有画出来";
  const p = document.createElement("p");
  p.textContent = paneErrorText(error);
  panel.append(h2, p);
  mountEl.append(panel);
}
