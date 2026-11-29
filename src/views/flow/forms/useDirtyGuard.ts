import { useCallback, useState } from "react";

export interface DirtyGuard {
  dirty: boolean;
  confirmOpen: boolean;
  markDirty(): void;
  requestClose(close: () => void): void;
  keepEditing(): void;
  discard(): void;
}

export function useDirtyGuard(): DirtyGuard {
  const [dirty, setDirty] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);

  const markDirty = useCallback(() => setDirty(true), []);

  const requestClose = useCallback(
    (close: () => void) => {
      if (!dirty) {
        close();
        return;
      }
      setPending(() => close);
      setConfirmOpen(true);
    },
    [dirty],
  );

  const keepEditing = useCallback(() => {
    setConfirmOpen(false);
    setPending(null);
  }, []);

  const discard = useCallback(() => {
    setConfirmOpen(false);
    const fn = pending;
    setPending(null);
    if (fn) fn();
  }, [pending]);

  return { dirty, confirmOpen, markDirty, requestClose, keepEditing, discard };
}
