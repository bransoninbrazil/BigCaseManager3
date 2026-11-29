import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

let root: Root | null = null;
let host: HTMLElement | null = null;

export function cleanup(): void {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
}
export function show(el: ReactElement): HTMLElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(el));
  return host;
}
export function rerender(el: ReactElement): void {
  act(() => root?.render(el));
}
export const q = (h: ParentNode, sel: string): HTMLElement => {
  const el = h.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(sel);
  return el;
};
export const all = (h: ParentNode, sel: string): HTMLElement[] => Array.from(h.querySelectorAll<HTMLElement>(sel));
export const byText = (h: ParentNode, sel: string, text: string): HTMLElement => {
  const el = all(h, sel).find((e) => e.textContent === text);
  if (!el) throw new Error(`${sel} ${text}`);
  return el;
};
export const click = (el: Element): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
export function type(el: HTMLInputElement | HTMLTextAreaElement, v: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  act(() => {
    set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
export function pick(el: HTMLSelectElement, v: string): void {
  act(() => {
    el.value = v;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
export const key = (el: Element, k: string): void => {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  });
};
export async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}
