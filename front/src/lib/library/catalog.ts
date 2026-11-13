import type { BookListItem, BookSort, GetWork } from "@/lib/api/types";
import { DEFAULT_SHELF_NAMES } from "./labels";

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "",
  ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h",
};

/**
 * Search key: lower case, no diacritics, one kind of apostrophe removed,
 * Cyrillic spelled in Latin. "O‘tkan" = "otkan"; "Мастер" = "master".
 */
export function searchKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[Ѐ-ӿ]/g, (ch) => CYRILLIC[ch] ?? ch)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['‘’ʻʼ`´]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Title, author or series match. `exact` = whole title (Goodreads import). */
export function bookMatches(work: GetWork, query: string, exact = false): boolean {
  const q = searchKey(query);
  if (!q) return true;
  const title = searchKey(work.canonical_title);
  if (exact) return title === q;
  return (
    title.includes(q) ||
    work.authors.some((a) => searchKey(a.name).includes(q)) ||
    work.series.some((s) => searchKey(s.name).includes(q))
  );
}

/** 4.5 → 4, 0.5 → 1: the star row a rating is counted in. */
export function starBucket(rating: number): number {
  return Math.min(5, Math.max(1, Math.floor(rating)));
}

/** Sort for the catalog. `popularity` breaks ties for "popular". */
export function sortBooks(items: BookListItem[], sort: BookSort, popularity: (workId: number) => number = () => 0): BookListItem[] {
  const list = [...items];
  const title = (b: BookListItem) => b.work.canonical_title;
  switch (sort) {
    case "title":
      return list.sort((a, b) => title(a).localeCompare(title(b), "uz"));
    case "newest":
      return list.sort((a, b) => b.work.created_at.localeCompare(a.work.created_at) || b.work.id - a.work.id);
    case "rating":
      return list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.ratings_count - a.ratings_count);
    default:
      return list.sort((a, b) => b.ratings_count - a.ratings_count || popularity(b.work.id) - popularity(a.work.id));
  }
}

export function isDefaultShelfName(name: string): boolean {
  const n = name.trim().toLowerCase();
  return (DEFAULT_SHELF_NAMES as readonly string[]).includes(n);
}

/** "YYYY-MM-DD" in the browser's time zone (the day a progress log belongs to). */
export function localDay(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Abdulla Qodiriy" or "A. Qodiriy, B. Boshqa". */
export function authorNames(work: Pick<GetWork, "authors">, short = false): string {
  return work.authors
    .map((a) => {
      if (!short) return a.name;
      const parts = a.name.split(" ");
      return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : a.name;
    })
    .join(", ");
}
