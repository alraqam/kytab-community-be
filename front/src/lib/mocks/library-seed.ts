/**
 * Library mock seed (phase 6): Malika's shelves from K-Shelf, reviews from
 * K-Book, goals, and catalog extras (years, bios) the backend may not have.
 * Dates are relative to "now" so "2026-yilda 19 kitob" stays true this year.
 */
import type {
  GetLibrarianSubmission,
  GetGoodreadsImportRow,
  GetProgressLog,
  GetReadingGoal,
  GetReadingPeriod,
  GetReview,
  GetReviewComment,
  GetReviewLike,
  GetShelf,
  GetShelfItem,
  ShelfDefault,
} from "@/lib/api/types";
import { hashString } from "@/lib/format";
import { seedPageCounts, seedUsers, seedWorks } from "./seed";

const DAY = 86_400_000;
const ago = (days: number, hour = 20) => {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const dayOnly = (days: number) => ago(days).slice(0, 10);
const username = (id: number) => seedUsers.find((u) => u.id === id)?.username ?? null;
const titleOf = (id: number) => seedWorks.find((w) => w.id === id)?.canonical_title ?? null;

export interface LibraryState {
  shelves: GetShelf[];
  items: GetShelfItem[];
  periods: GetReadingPeriod[];
  logs: GetProgressLog[];
  reviews: GetReview[];
  likes: GetReviewLike[];
  comments: GetReviewComment[];
  goals: GetReadingGoal[];
  submissions: GetLibrarianSubmission[];
  importRows: GetGoodreadsImportRow[];
  nextId: number;
}

export const DEFAULT_SHELVES: ShelfDefault[] = ["want_to_read", "currently_reading", "read", "did_not_finish"];

/* ---------- catalog extras ---------- */

/** First publication year by work (shown as "Birinchi nashr"). */
export const workYears: Record<number, number> = {
  1: 1926, 2: 1967, 3: 1961, 4: 1483, 5: 1972, 6: 1871, 7: 1936, 8: 1937, 9: 1974, 10: 1484, 11: 1913,
  12: 1866, 13: 1981, 14: 1934, 15: 2011, 16: 1968, 17: 1878, 18: 1994, 19: 1979, 20: 1813, 21: 1967,
  22: 1936, 23: 1965, 24: 1986, 25: 1984, 26: 1929, 27: 1982, 28: 1484, 29: 1484, 30: 1485, 31: 1971,
  32: 1972, 33: 1980, 34: 1970, 35: 1949, 36: 1943, 37: 1988, 38: 1968, 39: 1969, 40: 1988,
};

export const workPublishers: Record<number, string> = {
  1: "G'afur G'ulom nashriyoti",
  7: "Sharq",
  24: "Yangi asr avlodi",
  26: "G'afur G'ulom nashriyoti",
};

export const authorBios: Record<number, string> = {
  1: "Abdulla Qodiriy (1894–1938) — o'zbek romanchiligining asoschisi. \"O'tkan kunlar\" va \"Mehrobdan chayon\" romanlari o'zbek adabiyotining oltin fondiga kirgan.",
  4: "Alisher Navoiy (1441–1501) — shoir, mutafakkir va davlat arbobi. Turkiy tilda yozilgan \"Xamsa\" dostonlar turkumining muallifi.",
  7: "Cho'lpon (Abdulhamid Sulaymon o'g'li, 1897–1938) — shoir, dramaturg va romannavis, jadid adabiyotining yirik vakili.",
  15: "Ursula K. Le Guin (1929–2018) — amerikalik yozuvchi, \"Yer dengizi\" turkumi va ijtimoiy fantastika romanlari muallifi.",
  22: "Frank Herbert (1920–1986) — amerikalik fantast yozuvchi, \"Dune\" turkumining muallifi.",
  23: "O'tkir Hoshimov (1941–2013) — xalq yozuvchisi, \"Ikki eshik orasi\" romani va \"Dunyoning ishlari\" qissasi muallifi.",
};

/** "Kitobxon javonida" before counting mock users. [pending backend] */
export function shelvedBase(workId: number): number {
  const known: Record<number, number> = { 1: 3200, 3: 1480, 2: 2650, 7: 1900, 23: 2100, 26: 1650, 24: 1720 };
  return known[workId] ?? 40 + (hashString(`shelf-${workId}`) % 900);
}

/* ---------- Malika's library ---------- */

const READING = [1, 3, 4];
const WANT = [7, 8, 9, 22, 23, 12, 17, 33, 35, 37, 28, 40];
const READ = [26, 24, 27, 19, 25, 2, 5, 6, 10, 11, 13, 14, 15, 16, 18, 20, 21, 36, 38];
const DNF = [34];
const CUSTOM: { name: string; visibility: GetShelf["visibility"]; works: number[] }[] = [
  { name: "O'zbek klassikasi", visibility: "public", works: [1, 26, 24, 7, 8, 11, 19, 25, 27, 38, 9, 18, 13, 4] },
  { name: "Ilmiy fantastika", visibility: "followers_only", works: [3, 23, 5, 16, 35, 39, 31] },
  { name: "Qayta o'qiyman", visibility: "private", works: [26, 24, 2] },
];
/** Pages read so far on current books: O'tkan kunlar 150/368, Solaris 152/224, Hayrat ul-abror 22/160. */
const READING_PAGES: Record<number, number[]> = { 1: [40, 32, 28, 30, 20], 3: [50, 44, 58], 4: [12, 10] };
/** Malika's ratings on read books (K-Shelf stars). */
const MY_RATINGS: Record<number, number> = {
  26: 5, 24: 5, 27: 4, 19: 5, 25: 3, 2: 5, 5: 4.5, 6: 4, 10: 5, 11: 3.5, 13: 4.5, 14: 4, 15: 4, 16: 4.5, 18: 5, 20: 4, 21: 5, 36: 5, 38: 4.5,
};

function shelf(id: number, userId: number, name: string, isDefault: boolean, visibility: GetShelf["visibility"] = "public"): GetShelf {
  return { id, user_id: userId, username: username(userId), name, is_default: isDefault, visibility, created_at: "2026-03-14T10:00:00+05:00" };
}

export function emptyShelves(userId: number, firstId: number): GetShelf[] {
  return DEFAULT_SHELVES.map((name, i) => shelf(firstId + i, userId, name, true));
}

/* ---------- reviews from other readers ---------- */

const TEXTS: { workId: number; userId: number; rating: number | null; text: string; spoiler?: boolean; days: number; edited?: boolean }[] = [
  { workId: 1, userId: 3, rating: 5, text: "Har safar qayta o'qiganimda yangi narsa topaman. Qodiriyning tili — alohida zavq: eski so'zlar ko'p, lekin o'qish oson.", days: 14 },
  { workId: 1, userId: 2, rating: 5, text: "Kumushning o'limi sahnasi meni butunlay larzaga soldi. Otabekning so'nggi maktubi esa ||Kumush o'g'il tug'ib, keyin zaharlanadi|| — buni kutmagandim.", spoiler: true, days: 31 },
  { workId: 1, userId: 8, rating: 4, text: "Birinchi boblar sekin, lekin Marg'ilon safaridan keyin to'xtay olmadim. Klub bilan o'qish ancha qiziqroq.", days: 62, edited: true },
  { workId: 1, userId: 5, rating: 4.5, text: "Tarixiy fon juda boy. Toshkent va Marg'ilon tasvirlari ko'z oldimda jonlandi.", days: 90 },
  { workId: 1, userId: 6, rating: null, text: "Maktabda majburan o'qigandim, endi o'z xohishim bilan qayta o'qiyapman — butunlay boshqa kitob ekan.", days: 5 },
  { workId: 3, userId: 4, rating: 5, text: "Okean-sayyora — fantastikadagi eng g'alati va eng chiroyli g'oyalardan biri.", days: 20 },
  { workId: 3, userId: 7, rating: 4, text: "Oxiri ochiq qolgani menga yoqmadi: ||Kelvin sayyorada qoladi va Hari qaytmaydi||.", spoiler: true, days: 45 },
  { workId: 7, userId: 3, rating: 5, text: "Cho'lponning nasri she'rdek. Zebining taqdiri uzoq vaqt yodimdan chiqmadi.", days: 12 },
  { workId: 23, userId: 4, rating: 5, text: "Dunyo qurilishi bo'yicha tengi yo'q. Birinchi 100 betga sabr qiling.", days: 33 },
  { workId: 26, userId: 5, rating: 4.5, text: "\"O'tkan kunlar\"dan keyin o'qisangiz, Qodiriy qanchalik o'sganini ko'rasiz.", days: 70 },
];

function seedReviews(nextId: () => number): GetReview[] {
  const out: GetReview[] = [];
  const add = (workId: number, userId: number, rating: number | null, text: string | null, spoiler: boolean, days: number, edited = false) =>
    out.push({
      id: nextId(),
      user_id: userId,
      username: username(userId),
      work_id: workId,
      work_title: titleOf(workId),
      rating,
      text,
      contains_spoiler: spoiler,
      created_at: ago(days, 12),
      updated_at: edited ? ago(days - 1, 12) : null,
    });
  for (const t of TEXTS) add(t.workId, t.userId, t.rating, t.text, !!t.spoiler, t.days, t.edited);
  // Rating-only reviews so every book has an average.
  for (const w of seedWorks) {
    for (let u = 2; u <= 8; u++) {
      if (TEXTS.some((t) => t.workId === w.id && t.userId === u)) continue;
      const h = hashString(`r-${w.id}-${u}`);
      if (h % 3 === 0) continue;
      add(w.id, u, 3 + (h % 5) * 0.5, null, false, 3 + (h % 200));
    }
  }
  // Malika's own reviews on read books.
  for (const [id, rating] of Object.entries(MY_RATINGS)) {
    const workId = Number(id);
    const text = workId === 26 ? "Qodiriyning ikkinchi romani — saroy fitnalari va Anvarning jasorati. Qayta o'qishga arziydi." : null;
    add(workId, 1, rating, text, false, 20 + (workId % 40));
  }
  return out;
}

/* ---------- state ---------- */

export function seedLibraryState(): LibraryState {
  let id = 1000;
  const nextId = () => ++id;

  const shelves: GetShelf[] = [
    ...emptyShelves(1, 1),
    shelf(5, 1, CUSTOM[0].name, false, CUSTOM[0].visibility),
    shelf(6, 1, CUSTOM[1].name, false, CUSTOM[1].visibility),
    shelf(7, 1, CUSTOM[2].name, false, CUSTOM[2].visibility),
  ];
  const shelfId: Record<ShelfDefault, number> = { want_to_read: 1, currently_reading: 2, read: 3, did_not_finish: 4 };
  const items: GetShelfItem[] = [];
  const periods: GetReadingPeriod[] = [];
  const logs: GetProgressLog[] = [];

  const addItem = (shelfIdValue: number, workId: number, daysAgo: number) => {
    const item: GetShelfItem = {
      id: nextId(),
      shelf_id: shelfIdValue,
      work_id: workId,
      work_title: titleOf(workId),
      edition_id: workId,
      edition_title: titleOf(workId),
      created_at: ago(daysAgo, 10),
    };
    items.push(item);
    return item;
  };
  const addPeriod = (itemId: number, startDays: number, finishDays: number | null) => {
    const p: GetReadingPeriod = { id: nextId(), shelf_item_id: itemId, started_at: ago(startDays, 9), finished_at: finishDays === null ? null : ago(finishDays, 21) };
    periods.push(p);
    return p;
  };

  READING.forEach((workId, i) => {
    const item = addItem(shelfId.currently_reading, workId, 40 + i * 5);
    const chunks = READING_PAGES[workId];
    const period = addPeriod(item.id, chunks.length * 3 + 1, null);
    chunks.forEach((pages, k) => {
      const days = (chunks.length - k) * 3 - 2;
      logs.push({
        id: nextId(),
        user_id: 1,
        username: "malika",
        period_id: period.id,
        pages_read: pages,
        log_date: dayOnly(days),
        note: k === chunks.length - 1 && workId === 1 ? "Marg'ilon safari boshlandi." : null,
        created_at: ago(days, 22),
        updated_at: null,
      });
    });
  });
  WANT.forEach((workId, i) => addItem(shelfId.want_to_read, workId, 5 + i * 9));
  READ.forEach((workId, i) => {
    const finish = 8 + i * 16; // spread over this year
    const item = addItem(shelfId.read, workId, finish + 30);
    // Earlier reads (re-reads) for a few books, shown in the reading history.
    if ([26, 2, 5, 6].includes(workId)) addPeriod(item.id, 420 + i * 10, 400 + i * 10);
    addPeriod(item.id, finish + 12 + (workId % 9), finish);
  });
  DNF.forEach((workId) => {
    const item = addItem(shelfId.did_not_finish, workId, 120);
    addPeriod(item.id, 118, null);
  });
  CUSTOM.forEach((c, i) => c.works.forEach((workId, k) => addItem(5 + i, workId, 30 + k * 4)));

  const reviews = seedReviews(nextId);
  const likes: GetReviewLike[] = [];
  const comments: GetReviewComment[] = [];
  for (const r of reviews.filter((x) => x.text)) {
    const n = hashString(`likes-${r.id}`) % 7;
    for (let u = 1; u <= 8 && likes.filter((l) => l.review_id === r.id).length < n; u++) {
      if (u === r.user_id || u === 1) continue; // Malika has not liked anything yet
      likes.push({ id: nextId(), user_id: u, username: username(u), review_id: r.id });
    }
  }
  const first = reviews.find((r) => r.work_id === 1 && r.user_id === 3);
  if (first) {
    comments.push(
      { id: nextId(), user_id: 4, username: "javohir", review_id: first.id, text: "Rozi man! Ayniqsa Kumushning maktublari.", created_at: ago(12, 18), updated_at: ago(12, 18) },
      { id: nextId(), user_id: 2, username: "sardor", review_id: first.id, text: "Qaysi nashrini o'qiyapsiz? Izohlilari yaxshi.", created_at: ago(11, 9), updated_at: ago(11, 9) },
    );
  }

  const year = new Date().getFullYear();
  const goals: GetReadingGoal[] = [
    { id: nextId(), user_id: 1, username: "malika", year, target_count: 24, created_at: `${year}-01-03T10:00:00+05:00` },
    { id: nextId(), user_id: 1, username: "malika", year: year - 1, target_count: 6, created_at: `${year - 1}-01-05T10:00:00+05:00` },
  ];

  const importRows: GetGoodreadsImportRow[] = [];
  return { shelves, items, periods, logs, reviews, likes, comments, goals, submissions: [], importRows, nextId: id };
}

/** Page count of the primary edition. */
export const pagesOf = (workId: number): number | null => seedPageCounts[workId] ?? null;
