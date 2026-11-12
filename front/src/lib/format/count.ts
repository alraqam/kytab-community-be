/**
 * Counters. Uzbek nouns stay singular after a number ("41 a'zo", "14 javob"),
 * so there are no plural forms to pick.
 */

const groupFormatter = new Intl.NumberFormat("en-US");

/** 12 500 → "12 500" (space as thousands separator). */
export function formatNumber(n: number): string {
  return groupFormatter.format(n).replace(/,/g, " ");
}

/** 1 250 → "1,2 ming"; 3 400 000 → "3,4 mln". */
export function formatCompact(n: number): string {
  const trim = (v: number) => v.toFixed(1).replace(/\.0$/, "").replace(".", ",");
  if (n >= 1_000_000) return `${trim(n / 1_000_000)} mln`;
  if (n >= 10_000) return `${Math.round(n / 1000)} ming`;
  if (n >= 1_000) return `${trim(n / 1000)} ming`;
  return String(n);
}

/** count(41, "a'zo") → "41 a'zo". */
export function count(n: number, noun: string, compact = false): string {
  return `${compact ? formatCompact(n) : formatNumber(n)} ${noun}`;
}

/** Page range for milestones: (93, 184) → "93–184-bet". */
export function pageRange(from: number, to: number): string {
  return `${from}–${to}-bet`;
}

/** Ordinal label: (2, "bosqich") → "2-bosqich". */
export function ordinal(n: number, noun: string): string {
  return `${n}-${noun}`;
}
