import { useCallback, useEffect, useState } from "react";
import type { Route } from "../views/shared/services";

export interface Router {
  go(route: Route): void;
  current(): Route;
  subscribe(listener: (r: Route) => void): () => void;
}

export function createRouter(initial: Route): Router {
  let route: Route = initial;
  const listeners = new Set<(r: Route) => void>();
  return {
    go(next: Route): void {
      route = next;
      for (const l of listeners) l(route);
    },
    current(): Route {
      return route;
    },
    subscribe(listener: (r: Route) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useRoute(router: Router): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => router.current());
  useEffect(() => router.subscribe(setRoute), [router]);
  const go = useCallback((r: Route) => router.go(r), [router]);
  return [route, go];
}
