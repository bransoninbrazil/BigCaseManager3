import { createContext, useContext, type ReactElement, type ReactNode } from "react";
import { decodePrefs, encodePrefs, type FlowSpec } from "../../modules/store/contract";

export const DEFAULT_FLOW_SPEC: FlowSpec = {
  view: "flow",
  primary: null,
  priority: false,
  who: "all",
  status: "open",
};

export const PREFS_KEY = "bcm2:prefs";
export interface PrefsStorage {
  load(key: string): unknown;
  save(key: string, data: string): void;
}

export interface FlowSpecStore {
  get(): FlowSpec;
  set(patch: Partial<FlowSpec>): FlowSpec;
  subscribe(listener: (s: FlowSpec) => void): () => void;
}

export function createFlowSpecStore(initial: FlowSpec = DEFAULT_FLOW_SPEC, prefs?: PrefsStorage): FlowSpecStore {
  let current: FlowSpec;
  if (prefs) {
    const loaded = decodePrefs(prefs.load(PREFS_KEY));
    current = {
      view: "flow",
      primary: loaded.flow.primary,
      priority: loaded.flow.priority,
      who: loaded.flow.who,
      status: loaded.flow.status,
      secondary: loaded.flow.secondary,
      ...(loaded.flow.owner === undefined ? {} : { owner: loaded.flow.owner }),
    };
  } else {
    current = { ...initial };
  }
  const listeners = new Set<(s: FlowSpec) => void>();
  return {
    get(): FlowSpec {
      return current;
    },
    set(patch: Partial<FlowSpec>): FlowSpec {
      current = { ...current, ...patch };
      for (const l of listeners) l(current);
      if (prefs) {
        const prev = decodePrefs(prefs.load(PREFS_KEY));
        prefs.save(
          PREFS_KEY,
          encodePrefs({
            ...prev,
            v: 1,
            flow: {
              primary: current.primary,
              priority: current.priority,
              who: current.who,
              status: current.status,
              secondary: current.secondary ?? null,
              ...(current.owner === undefined ? {} : { owner: current.owner }),
            },
            done: {
              primary: current.primary,
              priority: current.priority,
              who: current.who,
            },
            tab: prev.tab,
          }),
        );
      }
      return current;
    },
    subscribe(listener: (s: FlowSpec) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const FlowSpecContext = createContext<FlowSpecStore | null>(null);

export function FlowSpecProvider({ store, children }: { store: FlowSpecStore; children: ReactNode }): ReactElement {
  return <FlowSpecContext.Provider value={store}>{children}</FlowSpecContext.Provider>;
}

export function useFlowSpec(): FlowSpecStore {
  const s = useContext(FlowSpecContext);
  if (!s) throw new Error("FlowSpecProvider 未提供");
  return s;
}
