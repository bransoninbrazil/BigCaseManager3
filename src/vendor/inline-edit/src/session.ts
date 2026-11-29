import { useCallback, useRef, useState } from "react";
import { blockImeNavKey } from "./ime";

export interface CellEditSessionOptions {
  initial?: string;
  multiline?: boolean;
  validate?: (value: string) => string | null;
  onCommit?: (value: string) => void | Promise<void>;
}

export interface CellEditKeyEvent {
  key: string;
  shiftKey?: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  isComposing?: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean; keyCode?: number };
}

export interface CellEditSession {
  editing: boolean;
  draft: string;
  invalid: string | null;
  start: (value?: string) => void;
  cancel: () => void;
  commit: () => Promise<void>;
  setDraft: (value: string) => void;
  handleKeyDown: (e: CellEditKeyEvent) => boolean;
}

export function isMultilineEnter(key: string, shiftKey: boolean, multiline: boolean): boolean {
  return multiline && key === "Enter" && shiftKey;
}

export function useCellEditSession(options: CellEditSessionOptions = {}): CellEditSession {
  const { initial = "", multiline = false, validate, onCommit } = options;
  const [editing, setEditing] = useState(false);
  const [draft, setDraftState] = useState(initial);
  const [invalid, setInvalid] = useState<string | null>(null);
  const locked = useRef(false);
  const original = useRef(initial);

  const start = useCallback((value?: string) => {
    const v = value ?? original.current;
    original.current = v;
    setDraftState(v);
    setInvalid(null);
    setEditing(true);
  }, []);

  const cancel = useCallback(() => {
    setEditing(false);
    setInvalid(null);
  }, []);

  const setDraft = useCallback((value: string) => {
    setDraftState(value);
    setInvalid(null);
  }, []);

  const commit = useCallback(async () => {
    if (locked.current) return;
    if (draft === original.current) {
      setEditing(false);
      return;
    }
    if (validate) {
      const msg = validate(draft);
      if (msg) {
        setInvalid(msg);
        return;
      }
    }
    locked.current = true;
    try {
      await onCommit?.(draft);
      original.current = draft;
      setEditing(false);
      setInvalid(null);
    } finally {
      queueMicrotask(() => { locked.current = false; });
    }
  }, [draft, onCommit, validate]);

  const handleKeyDown = useCallback((e: CellEditKeyEvent): boolean => {
    if (blockImeNavKey(e)) return true;
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
      return true;
    }
    if (e.key === "Enter") {
      if (isMultilineEnter(e.key, e.shiftKey === true, multiline)) return false;
      e.preventDefault();
      void commit();
      return true;
    }
    if (e.key === "Tab") {
      void commit();
      return false;
    }
    return false;
  }, [cancel, commit, multiline]);

  return { editing, draft, invalid, start, cancel, commit, setDraft, handleKeyDown };
}
