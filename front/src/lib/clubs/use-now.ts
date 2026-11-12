"use client";

import { useEffect, useState } from "react";

/**
 * The current time for render logic (render must stay pure, so the clock is
 * read once in a state initializer and then refreshed every `everyMs`).
 */
export function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
