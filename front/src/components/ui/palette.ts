import { hashString } from "@/lib/format";

/** Number of avatar color pairs and gradient pairs defined in globals.css. */
export const AVATAR_TONES = 6;
export const GRADIENTS = 8;

/** 1-based tone index for a name, so the same name always gets the same color. */
export function toneFor(seed: string | number, total: number): number {
  const n = typeof seed === "number" ? seed : hashString(seed);
  return (Math.abs(n) % total) + 1;
}

export function gradientStyle(tone: number, angle = 145): React.CSSProperties {
  return {
    backgroundImage: `linear-gradient(${angle}deg, var(--c-grad-${tone}-from), var(--c-grad-${tone}-to))`,
  };
}
