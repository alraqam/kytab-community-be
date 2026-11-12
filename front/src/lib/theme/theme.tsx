"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

export type ThemeName = "regular" | "dark" | "warm";

/** Themes that are designed and can be switched to. Dark and warm come later. */
export const AVAILABLE_THEMES: ThemeName[] = ["regular"];

interface ThemeValue {
  theme: ThemeName;
  /** Whether a theme other than "regular" can be picked yet. */
  canSwitch: boolean;
  setTheme(theme: ThemeName): void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

/**
 * Theme state. The root <html> carries data-theme="regular"; until the dark and
 * warm palettes exist, setTheme ignores anything that is not available.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const value = useMemo<ThemeValue>(
    () => ({
      theme: "regular",
      canSwitch: AVAILABLE_THEMES.length > 1,
      setTheme(theme) {
        if (!AVAILABLE_THEMES.includes(theme)) return;
        document.documentElement.dataset.theme = theme;
      },
    }),
    [],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
