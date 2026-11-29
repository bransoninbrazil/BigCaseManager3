import { useCallback, useEffect, useRef, useState } from "react";

export interface FlowNotice {
  kind: "done" | "deleted" | "error";
  text: string;
  undo?: () => void;
}

export const TOAST_MS = 3000;
export const TOAST_LEAVE_MS = 200;

export interface FlowToast {
  notice: FlowNotice | null;
  leaving: boolean;
  showNotice(n: FlowNotice): void;
  beginLeave(): void;
  dismissNotice(): void;
}

export function useFlowToast(): FlowToast {
  const [notice, setNotice] = useState<FlowNotice | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const removeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (removeTimerRef.current !== null) {
      clearTimeout(removeTimerRef.current);
      removeTimerRef.current = null;
    }
  }, []);

  const beginLeave = useCallback(() => {
    clearTimers();
    setLeaving(true);
    removeTimerRef.current = setTimeout(() => {
      removeTimerRef.current = null;
      setNotice(null);
      setLeaving(false);
    }, TOAST_LEAVE_MS);
  }, [clearTimers]);

  const showNotice = useCallback(
    (n: FlowNotice) => {
      clearTimers();
      setLeaving(false);
      setNotice(n);
      leaveTimerRef.current = setTimeout(() => {
        leaveTimerRef.current = null;
        beginLeave();
      }, TOAST_MS - TOAST_LEAVE_MS);
    },
    [clearTimers, beginLeave],
  );

  const dismissNotice = useCallback(() => {
    clearTimers();
    setNotice(null);
    setLeaving(false);
  }, [clearTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  return { notice, leaving, showNotice, beginLeave, dismissNotice };
}
