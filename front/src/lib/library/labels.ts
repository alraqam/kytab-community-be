import type { ShelfDefault, ShelfVisibility } from "@/lib/api/types";

/** Backend names of the four exclusive status shelves. */
export const DEFAULT_SHELF_NAMES = ["want_to_read", "currently_reading", "read", "did_not_finish"] as const;

/** Status labels as in the design (first person). */
export const STATUS_LABEL: Record<ShelfDefault, string> = {
  want_to_read: "O'qimoqchiman",
  currently_reading: "O'qiyapman",
  read: "O'qiganman",
  did_not_finish: "Tashlab qo'ydim",
};

/** Order used in menus and tabs. */
export const STATUS_ORDER: ShelfDefault[] = ["want_to_read", "currently_reading", "read", "did_not_finish"];

/** Display name of any shelf: status label for default shelves, the name otherwise. */
export function shelfName(shelf: { name: string; is_default: boolean }): string {
  return shelf.is_default ? (STATUS_LABEL[shelf.name as ShelfDefault] ?? shelf.name) : shelf.name;
}

export const VISIBILITY_LABEL: Record<ShelfVisibility, string> = {
  public: "Hammaga ochiq",
  followers_only: "Faqat kuzatuvchilar",
  private: "Faqat men",
};

export const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY_LABEL) as ShelfVisibility[]).map((v) => ({ value: v, label: VISIBILITY_LABEL[v] }));

/** Language names for book metadata (ISO 639-1 → Uzbek). */
const BOOK_LANGUAGES: Record<string, string> = {
  uz: "O'zbekcha",
  ru: "Ruscha",
  en: "Inglizcha",
  tr: "Turkcha",
  de: "Nemischa",
  fr: "Fransuzcha",
  es: "Ispancha",
  pt: "Portugalcha",
  pl: "Polyakcha",
  ar: "Arabcha",
  fa: "Forscha",
};

export function bookLanguage(code: string | null | undefined): string | null {
  if (!code) return null;
  return BOOK_LANGUAGES[code.toLowerCase()] ?? code;
}

/** Options for "Til" in the submission form. */
export const BOOK_LANGUAGE_OPTIONS = Object.entries(BOOK_LANGUAGES).map(([value, label]) => ({ value, label }));

/** 4.5 → "4,5" (Uzbek decimal comma is not used in the design; it shows "4.9"). */
export function formatRating(value: number | null | undefined): string {
  return value == null ? "—" : value.toFixed(1);
}
