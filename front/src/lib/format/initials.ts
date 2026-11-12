/** "Qodiriy davrasi" → "QD", "Sardor T." → "ST", "malika" → "M". */
export function initials(name: string, max = 2): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  return words
    .slice(0, max)
    .map((w) => w.replace(/^['-]+/, "")[0] ?? "")
    .join("")
    .toUpperCase();
}

/** Stable hash (FNV-1a) so the same name always gets the same color. */
export function hashString(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
