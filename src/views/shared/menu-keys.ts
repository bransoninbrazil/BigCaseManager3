import { useEffect, useRef, type RefObject } from "react";

const ITEM = '[role="menuitem"]:not(:disabled):not([aria-disabled="true"])';

/** 菜单里可走到的项（跳过置灰）。 */
export function menuItems(menu: HTMLElement): HTMLElement[] {
  return Array.from(menu.querySelectorAll<HTMLElement>(ITEM));
}

/** 方向键 / Home / End 的下一个下标（循环）；其它键返回 null。 */
export function nextIndex(count: number, current: number, key: string): number | null {
  if (count === 0) return null;
  if (key === "ArrowDown") return current < 0 ? 0 : (current + 1) % count;
  if (key === "ArrowUp") return current < 0 ? count - 1 : (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * 无障碍 3：菜单打开时聚焦第一项；↑↓/Home/End 在项间移动，Enter/空格由按钮本身执行；
 * Tab 关菜单（焦点照常前进）；关上后若焦点落空或还在菜单里，还给打开它的按钮。Esc 仍由各菜单原有逻辑关闭。
 */
export function useMenuKeys(menuRef: RefObject<HTMLElement | null>, open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (!menu) return;
    const opener = document.activeElement instanceof HTMLElement && !menu.contains(document.activeElement) ? document.activeElement : null;
    menuItems(menu)[0]?.focus();
    const onKey = (e: KeyboardEvent): void => {
      const items = menuItems(menu);
      const at = items.indexOf(document.activeElement as HTMLElement);
      const n = nextIndex(items.length, at, e.key);
      if (n !== null) {
        e.preventDefault();
        items[n]?.focus();
        return;
      }
      if (e.key === "Tab") closeRef.current();
    };
    menu.addEventListener("keydown", onKey);
    return () => {
      menu.removeEventListener("keydown", onKey);
      const active = document.activeElement;
      const lost = active === null || active === document.body || menu.contains(active) || !active.isConnected;
      if (opener && opener.isConnected && lost) opener.focus();
    };
  }, [menuRef, open]);
}
