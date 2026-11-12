"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";

export interface QueryState<T> {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

interface Settled<T> {
  data: T | undefined;
  error: Error | null;
  /** The request this result belongs to; loading = it is not the current one. */
  request: object | null;
}

/**
 * Minimal client-side data hook: runs `fn` on mount and whenever `deps`
 * change, ignores stale responses, keeps the previous data while reloading.
 * Enough until a phase needs real caching. `deps` must be JSON-serializable.
 */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = []): QueryState<T> {
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>({ data: undefined, error: null, request: null });

  // A new identity per (deps, reload) combination, kept until they change.
  const key = JSON.stringify([tick, deps]);
  const request = useMemo(() => ({ key }), [key]);
  const run = useEffectEvent(fn);

  useEffect(() => {
    let alive = true;
    run().then(
      (data) => alive && setSettled({ data, error: null, request }),
      (e: unknown) =>
        alive &&
        setSettled((prev) => ({ data: prev.data, error: e instanceof Error ? e : new Error(String(e)), request })),
    );
    return () => {
      alive = false;
    };
  }, [request]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: settled.data, error: settled.error, loading: settled.request !== request, reload };
}
