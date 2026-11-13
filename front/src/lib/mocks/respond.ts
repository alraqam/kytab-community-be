/** Latency helpers for the Phase 8/9 mock modules (same timing as mocks/adapter.ts). */
import { ApiError } from "@/lib/api/http";

const LATENCY_MS = 180;

export function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS));
}

export function fail(status: number, detail: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new ApiError(status, detail)), LATENCY_MS));
}

/** Small localStorage-backed store with its own key, so new mock domains don't touch db.ts. */
export function createStore<S>(key: string, seed: () => S) {
  let cache: S | null = null;
  const load = (): S => {
    if (cache) return cache;
    try {
      const raw = typeof window === "undefined" ? null : window.localStorage.getItem(key);
      cache = raw ? ({ ...seed(), ...(JSON.parse(raw) as S) } as S) : seed();
    } catch {
      cache = seed();
    }
    return cache;
  };
  return {
    get: load,
    mutate<T>(fn: (state: S) => T): T {
      const state = load();
      const result = fn(state);
      try {
        window.localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* storage unavailable */
      }
      return result;
    },
  };
}
