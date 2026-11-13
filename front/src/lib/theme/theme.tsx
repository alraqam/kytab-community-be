"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";

export type ThemeName = "regular" | "dark" | "warm";

export const AVAILABLE_THEMES: ThemeName[] = ["regular", "warm", "dark"];

export const THEME_LABEL: Record<ThemeName, string> = {
  regular: "Kunduzgi",
  warm: "Iliq",
  dark: "Tungi",
};

/** Same key the inline script in app/layout.tsx reads before the first paint. */
export const THEME_KEY = "kd.theme";

interface ThemeValue {
  theme: ThemeName;
  canSwitch: boolean;
  setTheme(theme: ThemeName): void;
}

const ThemeContext = createContext<ThemeValue | null>(null);
const listeners = new Set<() => void>();

function current(): ThemeName {
  const t = document.documentElement.dataset.theme as ThemeName | undefined;
  return t && AVAILABLE_THEMES.includes(t) ? t : "regular";
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Theme state. <html data-theme> is the source of truth: the inline script sets
 * it from localStorage before React loads, and setTheme updates both.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, current, () => "regular" as ThemeName);
  const setTheme = useCallback((next: ThemeName) => {
    if (!AVAILABLE_THEMES.includes(next)) return;
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage unavailable: keep for this page only */
    }
    listeners.forEach((fn) => fn());
  }, []);
  const value = useMemo<ThemeValue>(() => ({ theme, canSwitch: true, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
