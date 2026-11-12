import type { ClubType } from "@/lib/api/types";

export const CLUB_TYPE_LABEL: Record<ClubType, string> = {
  public: "Ochiq",
  private: "Yopiq",
  secret: "Maxfiy",
};

/** Discussion languages offered in the UI. `label` for one language, `short` in lists. */
export const LANGUAGES = [
  { code: "uz", label: "O'zbekcha", short: "O'zbek" },
  { code: "ru", label: "Ruscha", short: "Rus" },
  { code: "en", label: "Inglizcha", short: "Ingliz" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

/** ["uz"] → "O'zbekcha"; ["uz","en"] → "O'zbek, Ingliz" (as in the design). */
export function languageLabel(codes: string[]): string {
  const known = LANGUAGES.filter((l) => codes.includes(l.code));
  if (known.length === 0) return "";
  if (known.length === 1) return known[0].label;
  return known.map((l) => l.short).join(", ");
}

/** Reverse of languageLabel for the backend's free-text `language` field. */
export function languageCodes(label: string | null | undefined): string[] {
  if (!label) return [];
  const text = label.toLowerCase();
  return LANGUAGES.filter((l) => text.includes(l.short.toLowerCase())).map((l) => l.code);
}

/** "Ochiq · 41 a'zo · O'zbekcha" */
export function clubMeta(club: { club_type: ClubType; member_count: number; language_codes?: string[]; language?: string | null }): string {
  const lang = club.language_codes?.length ? languageLabel(club.language_codes) : (club.language ?? "");
  return [CLUB_TYPE_LABEL[club.club_type], `${club.member_count} a'zo`, lang].filter(Boolean).join(" · ");
}
