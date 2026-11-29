export function isImeKey(
  e: { isComposing?: boolean; keyCode?: number; nativeEvent?: { isComposing?: boolean; keyCode?: number } },
  composing = false,
): boolean {
  if (composing) return true;
  if (e.isComposing === true) return true;
  const n = e.nativeEvent;
  if (n && (n.isComposing === true || n.keyCode === 229)) return true;
  if (e.keyCode === 229) return true;
  return false;
}

export function blockImeNavKey(
  e: {
    key: string;
    preventDefault(): void;
    stopPropagation(): void;
    isComposing?: boolean;
    keyCode?: number;
    nativeEvent?: { isComposing?: boolean; keyCode?: number };
  },
  composing = false,
): boolean {
  if (!isImeKey(e, composing)) return false;
  if (e.key !== "Tab" && e.key !== "Enter" && e.key !== "Escape") return false;
  e.preventDefault();
  e.stopPropagation();
  return true;
}
