/**
 * Mock adapter for `api.library` (phase 6). State lives in localStorage under
 * `kd.mock.library.v1`; clear it to reset. Behaviour follows the backend:
 * one exclusive status per work, starting a period moves the book to
 * "currently reading", reaching the last page closes the period and moves it
 * to "read". Moving between status shelves keeps history here; with the real
 * API it does not yet (see library-real.ts).
 */
import type { LibraryApi } from "@/lib/api/library-contract";
import { ApiError } from "@/lib/api/http";
import type {
  BookListItem,
  ClubReadingWork,
  GetEdition,
  GetGoodreadsImportRow,
  GetLibrarianSubmission,
  GetReadingPeriod,
  GetReview,
  GetShelf,
  GetShelfItem,
  GetWork,
  RatingSummary,
  ReadingProgress,
  ReviewView,
  ShelfBook,
  ShelfDefault,
  WorkLibraryState,
} from "@/lib/api/types";
import { bookMatches, isDefaultShelfName, localDay, sortBooks, starBucket } from "@/lib/library/catalog";
import { parseGoodreadsCsv } from "@/lib/library/goodreads";
import { mockAccounts } from "./accounts";
import { mockDb } from "./db";
import {
  authorBios,
  DEFAULT_SHELVES,
  emptyShelves,
  pagesOf,
  seedLibraryState,
  shelvedBase,
  workPublishers,
  workYears,
  type LibraryState,
} from "./library-seed";
import { hydrateCatalog } from "./catalog-store";
import { seedAuthors, seedSeries, seedUsers, seedWorks } from "./seed";

const KEY = "kd.mock.library.v1";
/** Queries "Boshqa kitoblarni izlash" was pressed for (mock Open Library has nothing more). */
const searchedMore = new Set<string>();
const LATENCY_MS = 180;

let cache: LibraryState | null = null;

function db(): LibraryState {
  if (cache) return cache;
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as LibraryState) : seedLibraryState();
  } catch {
    cache = seedLibraryState();
  }
  return cache;
}

function save<T>(fn: (s: LibraryState) => T): T {
  const s = db();
  const result = fn(s);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
  return result;
}

const newId = (s: LibraryState) => ++s.nextId;

// Librarian edits (phase 9) live on the seed arrays; load them before any catalog read.
hydrateCatalog();

/** Books on the user's "currently reading" shelf with their personal progress (home hero card). */
export function currentlyReading(uid: number): { work: GetWork; pages_read: number; total_pages: number | null; percent: number | null; updated_at: string }[] {
  const s = db();
  const reading = shelvesOf(s, uid).find((x) => x.is_default && x.name === "currently_reading");
  if (!reading) return [];
  return s.items
    .filter((i) => i.shelf_id === reading.id)
    .map((i) => {
      const work = seedWorks.find((w) => w.id === i.work_id);
      const p = progressOf(s, uid, i.work_id);
      const last = p?.logs.at(-1)?.log_date ?? p?.period.started_at ?? i.created_at;
      return work ? { work, pages_read: p?.pages_read ?? 0, total_pages: p?.total_pages ?? null, percent: p?.percent ?? null, updated_at: last } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

/** Library store access for the staff mocks (librarian queue). */
export const libraryStore = { get: db, mutate: save, newId };
const now = () => new Date().toISOString();

function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS));
}

function fail(status: number, detail: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new ApiError(status, detail)), LATENCY_MS));
}

/** Runs `fn` as the signed-in user; 401 for guests, ApiError thrown inside becomes a rejection. */
function asUser<T>(fn: (uid: number) => T): Promise<T> {
  const uid = mockAccounts.currentId;
  if (!uid) return fail(401, "Not authenticated");
  try {
    return reply(fn(uid));
  } catch (e) {
    if (e instanceof ApiError) return fail(e.status, e.message);
    throw e;
  }
}

const usernameOf = (uid: number) => mockAccounts.byId(uid)?.username ?? seedUsers.find((u) => u.id === uid)?.username ?? null;

function workOr404(workId: number): GetWork {
  const w = seedWorks.find((x) => x.id === workId);
  if (!w) throw new ApiError(404, "Work not found");
  return w;
}

/* ---------- catalog ---------- */

function summary(workId: number): RatingSummary {
  const rated = db().reviews.filter((r) => r.work_id === workId && r.rating != null);
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of rated) distribution[starBucket(r.rating!) - 1] += 1;
  const average = rated.length ? rated.reduce((a, r) => a + r.rating!, 0) / rated.length : null;
  return { average: average === null ? null : Math.round(average * 10) / 10, count: rated.length, distribution };
}

function listItem(work: GetWork): BookListItem {
  const s = summary(work.id);
  return { work, rating: s.average, ratings_count: s.count };
}

function edition(work: GetWork): GetEdition {
  return {
    id: work.id,
    work_id: work.id,
    work_title: work.canonical_title,
    title: work.canonical_title,
    language: work.primary_language ?? "uz",
    publisher: workPublishers[work.id] ?? null,
    published_year: workYears[work.id] ?? null,
    pages_count: pagesOf(work.id),
    isbn: null,
    cover_url: null,
    google_books_id: "",
    open_library_id: "",
    is_primary: true,
    created_at: work.created_at,
    updated_at: work.updated_at,
  };
}

/* ---------- shelves ---------- */

function shelvesOf(s: LibraryState, uid: number): GetShelf[] {
  if (!s.shelves.some((x) => x.user_id === uid && x.is_default)) {
    // Like the backend, every account has the four default shelves.
    const first = s.nextId + 1;
    s.nextId += DEFAULT_SHELVES.length;
    s.shelves.push(...emptyShelves(uid, first).map((x) => ({ ...x, username: usernameOf(uid) })));
  }
  return s.shelves.filter((x) => x.user_id === uid);
}

function defaultShelf(s: LibraryState, uid: number, name: ShelfDefault): GetShelf {
  return shelvesOf(s, uid).find((x) => x.is_default && x.name === name)!;
}

function ownShelf(s: LibraryState, uid: number, shelfId: number): GetShelf {
  const shelf = s.shelves.find((x) => x.id === shelfId);
  if (!shelf) throw new ApiError(404, "Shelf not found");
  if (shelf.user_id !== uid) throw new ApiError(403, "Is not shelf owner");
  return shelf;
}

/** The item on one of the user's default shelves for this work. */
function statusItem(s: LibraryState, uid: number, workId: number): { item: GetShelfItem; status: ShelfDefault } | null {
  for (const shelf of shelvesOf(s, uid).filter((x) => x.is_default)) {
    const item = s.items.find((i) => i.shelf_id === shelf.id && i.work_id === workId);
    if (item) return { item, status: shelf.name as ShelfDefault };
  }
  return null;
}

function activePeriod(s: LibraryState, itemId: number): GetReadingPeriod | null {
  return s.periods.find((p) => p.shelf_item_id === itemId && p.finished_at === null) ?? null;
}

function myReview(s: LibraryState, uid: number, workId: number): GetReview | null {
  const mine = s.reviews.filter((r) => r.user_id === uid && r.work_id === workId);
  return mine.sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

function progressOf(s: LibraryState, uid: number, workId: number): ReadingProgress | null {
  const st = statusItem(s, uid, workId);
  if (!st || st.status !== "currently_reading") return null;
  const period = activePeriod(s, st.item.id);
  if (!period) return null;
  const logs = s.logs.filter((l) => l.period_id === period.id).sort((a, b) => a.log_date.localeCompare(b.log_date));
  const pagesRead = logs.reduce((a, l) => a + l.pages_read, 0);
  const total = st.item.edition_id ? pagesOf(st.item.work_id) : null;
  return {
    work_id: workId,
    shelf_id: st.item.shelf_id,
    shelf_item_id: st.item.id,
    period,
    pages_read: pagesRead,
    total_pages: total,
    percent: total ? Math.min(100, Math.round((pagesRead / total) * 100)) : null,
    logs,
  };
}

function clubReadingName(uid: number, workId: number): string | null {
  const m = mockDb();
  const club = m.memberships
    .filter((x) => x.user_id === uid)
    .map((x) => m.clubs.find((c) => c.id === x.club_id))
    .find((c) => c && m.extras[c.id]?.workId === workId);
  return club?.name ?? null;
}

function shelfBook(s: LibraryState, uid: number, item: GetShelfItem): ShelfBook | null {
  const work = seedWorks.find((w) => w.id === item.work_id);
  if (!work) return null;
  const st = statusItem(s, uid, item.work_id);
  const finished = st ? s.periods.filter((p) => p.shelf_item_id === st.item.id && p.finished_at).map((p) => p.finished_at!) : [];
  const progress = progressOf(s, uid, item.work_id);
  return {
    item,
    work,
    pages: pagesOf(work.id),
    status: st?.status ?? null,
    my_rating: myReview(s, uid, work.id)?.rating ?? null,
    read_at: finished.sort().at(-1) ?? null,
    progress: progress ? { pages_read: progress.pages_read, total: progress.total_pages, percent: progress.percent } : null,
    club_name: st?.status === "currently_reading" ? clubReadingName(uid, work.id) : null,
  };
}

function shelfWithBooks(s: LibraryState, uid: number, shelf: GetShelf) {
  const books = s.items
    .filter((i) => i.shelf_id === shelf.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((i) => shelfBook(s, uid, i))
    .filter((b): b is ShelfBook => b !== null);
  return { shelf, books };
}

function workState(s: LibraryState, uid: number, workId: number): WorkLibraryState {
  const st = statusItem(s, uid, workId);
  const custom = shelvesOf(s, uid).filter((x) => !x.is_default);
  return {
    status: st?.status ?? null,
    item: st?.item ?? null,
    custom_shelf_ids: custom.filter((c) => s.items.some((i) => i.shelf_id === c.id && i.work_id === workId)).map((c) => c.id),
    progress: progressOf(s, uid, workId),
    my_review: myReview(s, uid, workId),
  };
}

function addItem(s: LibraryState, shelfId: number, workId: number): GetShelfItem {
  const work = workOr404(workId);
  const item: GetShelfItem = {
    id: newId(s),
    shelf_id: shelfId,
    work_id: workId,
    work_title: work.canonical_title,
    edition_id: workId,
    edition_title: work.canonical_title,
    created_at: now(),
  };
  s.items.push(item);
  return item;
}

function setStatus(s: LibraryState, uid: number, workId: number, status: ShelfDefault | null) {
  workOr404(workId);
  const st = statusItem(s, uid, workId);
  if (status === null) {
    if (st) {
      const periodIds = s.periods.filter((p) => p.shelf_item_id === st.item.id).map((p) => p.id);
      s.logs = s.logs.filter((l) => !periodIds.includes(l.period_id));
      s.periods = s.periods.filter((p) => p.shelf_item_id !== st.item.id);
      s.items = s.items.filter((i) => i.id !== st.item.id);
    }
    return;
  }
  const target = defaultShelf(s, uid, status);
  const item = st?.item ?? addItem(s, target.id, workId);
  item.shelf_id = target.id;
  const active = activePeriod(s, item.id);
  if (status === "currently_reading" && !active) {
    s.periods.push({ id: newId(s), shelf_item_id: item.id, started_at: now(), finished_at: null });
  }
  if (status === "read") {
    if (active) active.finished_at = now();
    else s.periods.push({ id: newId(s), shelf_item_id: item.id, started_at: now(), finished_at: now() });
  }
}

/* ---------- reviews ---------- */

/** A person's reviews for their profile, newest first. */
export function reviewsByUser(userId: number): ReviewView[] {
  const s = db();
  return s.reviews
    .filter((r) => r.user_id === userId)
    .map((r) => reviewView(s, mockAccounts.currentId, r))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function reviewView(s: LibraryState, uid: number | null, r: GetReview): ReviewView {
  const likes = s.likes.filter((l) => l.review_id === r.id);
  return {
    ...r,
    likes_count: likes.length,
    liked_by_me: uid !== null && likes.some((l) => l.user_id === uid),
    comments_count: s.comments.filter((c) => c.review_id === r.id).length,
  };
}

function reviewOr404(s: LibraryState, workId: number, reviewId: number): GetReview {
  const r = s.reviews.find((x) => x.id === reviewId && x.work_id === workId);
  if (!r) throw new ApiError(404, "Review not found");
  return r;
}

function checkReview(body: { rating: number | null; text: string | null }) {
  if (!body.rating && !body.text?.trim()) throw new ApiError(400, "Review should contain either rating or text");
  if (body.rating != null && (body.rating < 0.5 || body.rating > 5 || body.rating * 2 !== Math.round(body.rating * 2))) {
    throw new ApiError(422, "Rating must be in increments of 0.5");
  }
}

/* ---------- goals ---------- */

function readCount(s: LibraryState, uid: number, year: number): number {
  const itemIds = new Map(s.items.filter((i) => shelvesOf(s, uid).some((sh) => sh.id === i.shelf_id)).map((i) => [i.id, i.work_id]));
  const works = new Set<number>();
  for (const p of s.periods) {
    if (p.finished_at && itemIds.has(p.shelf_item_id) && new Date(p.finished_at).getFullYear() === year) works.add(itemIds.get(p.shelf_item_id)!);
  }
  return works.size;
}

/* ---------- the adapter ---------- */

export const mockLibraryApi: LibraryApi = {
  books: {
    list({ q, genre, sort = "popular", page = 1, size = 10, more = false }) {
      const works = seedWorks.filter((w) => (!q || bookMatches(w, q)) && (!genre || w.genres.some((g) => g.slug === genre)));
      const items = sortBooks(works.map(listItem), sort, shelvedBase);
      // No Open Library in mocks: "search more" is offered once per query and finds nothing new.
      const term = q?.trim().toLowerCase() ?? "";
      if (term && more) searchedMore.add(term);
      return reply({
        items: items.slice((page - 1) * size, page * size),
        page,
        total_items: items.length,
        has_next_page: page * size < items.length,
        can_search_more: term.length >= 2 && !genre && !searchedMore.has(term),
      });
    },
    get(workId) {
      const work = seedWorks.find((w) => w.id === workId);
      if (!work) return fail(404, "Work not found");
      const s = db();
      const shelvedUsers = new Set(
        s.items.filter((i) => i.work_id === workId).map((i) => s.shelves.find((x) => x.id === i.shelf_id)?.user_id),
      ).size;
      return reply({ work, edition: edition(work), rating: summary(workId), shelved_count: shelvedBase(workId) + shelvedUsers });
    },
    similar(workId, limit = 3) {
      const work = seedWorks.find((w) => w.id === workId);
      if (!work) return fail(404, "Work not found");
      const score = (w: GetWork) =>
        (w.authors.some((a) => work.authors.some((b) => a.id === b.id)) ? 2 : 0) +
        w.genres.filter((g) => work.genres.some((x) => x.id === g.id)).length;
      const list = seedWorks
        .filter((w) => w.id !== workId && score(w) > 0)
        .map((w) => ({ w, sc: score(w) }))
        .sort((a, b) => b.sc - a.sc || a.w.id - b.w.id)
        .slice(0, limit)
        .map(({ w }) => listItem(w));
      return reply(list);
    },
    readingInClubs(limit = 6) {
      const m = mockDb();
      const counts = new Map<number, number>();
      for (const c of m.clubs) {
        const workId = m.extras[c.id]?.workId;
        if (c.club_type !== "secret" && !c.is_archived && workId) counts.set(workId, (counts.get(workId) ?? 0) + 1);
      }
      const rows = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, limit)
        .map(([workId, club_count]) => ({ work: seedWorks.find((w) => w.id === workId)!, club_count }))
        .filter((r) => r.work);
      return reply(rows);
    },
    clubsReading(workId) {
      const m = mockDb();
      const uid = mockAccounts.currentId;
      const today = localDay();
      const rows: ClubReadingWork[] = m.clubs
        .filter((c) => m.extras[c.id]?.workId === workId && !c.is_archived)
        .filter((c) => c.club_type !== "secret" || m.memberships.some((x) => x.club_id === c.id && x.user_id === uid))
        .map((c) => {
          const session = m.sessions.find((x) => x.club_id === c.id && x.status === "active");
          const milestones = (session ? m.milestones.filter((x) => x.session_id === session.id) : []).sort((a, b) => a.order_index - b.order_index);
          const current = milestones.findIndex((x) => x.target_date >= today);
          return {
            club_id: c.id,
            name: c.name,
            club_type: c.club_type,
            member_count: c.member_count,
            cover: c.cover,
            cover_tone: m.extras[c.id]?.tone ?? null,
            stage_label: milestones.length ? `${(current === -1 ? milestones.length - 1 : current) + 1}-bosqich` : null,
          };
        });
      return reply(rows);
    },
  },

  authors: {
    page(authorId) {
      const author = seedAuthors.find((a) => a.id === authorId);
      if (!author) return fail(404, "Author not found");
      const works = seedWorks.filter((w) => w.authors.some((a) => a.id === authorId));
      const series = works.flatMap((w) => w.series).filter((x, i, arr) => arr.findIndex((y) => y.id === x.id) === i);
      return reply({ author: { ...author, bio: author.bio ?? authorBios[authorId] ?? null }, works: works.map(listItem), series });
    },
  },

  series: {
    page(seriesId) {
      const series = seedSeries.find((x) => x.id === seriesId);
      if (!series) return fail(404, "Series not found");
      const works = series.workIds.map((id) => seedWorks.find((w) => w.id === id)!).filter(Boolean);
      return reply({ series: { id: series.id, name: series.name }, works: works.map(listItem) });
    },
  },

  reviews: {
    list(workId, { sort = "newest", stars = null } = {}) {
      const s = db();
      const uid = mockAccounts.currentId;
      let list = s.reviews.filter((r) => r.work_id === workId).map((r) => reviewView(s, uid, r));
      if (stars) list = list.filter((r) => r.rating != null && starBucket(r.rating) === stars);
      list.sort((a, b) => (sort === "most_liked" ? b.likes_count - a.likes_count : 0) || b.created_at.localeCompare(a.created_at));
      return reply(list);
    },
    summary: (workId) => reply(summary(workId)),
    create(workId, body) {
      return asUser((uid) =>
        save((s) => {
          workOr404(workId);
          checkReview(body);
          const r: GetReview = {
            id: newId(s),
            user_id: uid,
            username: usernameOf(uid),
            work_id: workId,
            work_title: seedWorks.find((w) => w.id === workId)?.canonical_title ?? null,
            rating: body.rating,
            text: body.text?.trim() || null,
            contains_spoiler: body.contains_spoiler,
            created_at: now(),
            updated_at: null,
          };
          s.reviews.push(r);
          return r;
        }),
      );
    },
    update(workId, reviewId, body) {
      return asUser((uid) =>
        save((s) => {
          const r = reviewOr404(s, workId, reviewId);
          if (r.user_id !== uid) throw new ApiError(403, "Is not review owner");
          checkReview(body);
          Object.assign(r, { rating: body.rating, text: body.text?.trim() || null, contains_spoiler: body.contains_spoiler, updated_at: now() });
        }),
      );
    },
    remove(workId, reviewId) {
      return asUser((uid) =>
        save((s) => {
          const r = reviewOr404(s, workId, reviewId);
          if (r.user_id !== uid) throw new ApiError(403, "Is not review owner");
          s.reviews = s.reviews.filter((x) => x.id !== reviewId);
          s.likes = s.likes.filter((x) => x.review_id !== reviewId);
          s.comments = s.comments.filter((x) => x.review_id !== reviewId);
        }),
      );
    },
    like(workId, reviewId) {
      return asUser((uid) =>
        save((s) => {
          reviewOr404(s, workId, reviewId);
          if (s.likes.some((l) => l.review_id === reviewId && l.user_id === uid)) throw new ApiError(409, "Like for this review already exists");
          s.likes.push({ id: newId(s), user_id: uid, username: usernameOf(uid), review_id: reviewId });
        }),
      );
    },
    unlike(workId, reviewId) {
      return asUser((uid) =>
        save((s) => {
          reviewOr404(s, workId, reviewId);
          s.likes = s.likes.filter((l) => !(l.review_id === reviewId && l.user_id === uid));
        }),
      );
    },
    comments(workId, reviewId) {
      const s = db();
      if (!s.reviews.some((r) => r.id === reviewId && r.work_id === workId)) return fail(404, "Review not found");
      return reply(s.comments.filter((c) => c.review_id === reviewId).sort((a, b) => a.created_at.localeCompare(b.created_at)));
    },
    addComment(workId, reviewId, text) {
      return asUser((uid) =>
        save((s) => {
          reviewOr404(s, workId, reviewId);
          const c = { id: newId(s), user_id: uid, username: usernameOf(uid), review_id: reviewId, text: text.trim(), created_at: now(), updated_at: now() };
          s.comments.push(c);
          return c;
        }),
      );
    },
    updateComment(workId, reviewId, commentId, text) {
      return asUser((uid) =>
        save((s) => {
          const c = s.comments.find((x) => x.id === commentId && x.review_id === reviewId);
          if (!c) throw new ApiError(404, "Comment not found");
          if (c.user_id !== uid) throw new ApiError(403, "Only comment owners can update");
          c.text = text;
          c.updated_at = now();
        }),
      );
    },
    removeComment(workId, reviewId, commentId) {
      return asUser((uid) =>
        save((s) => {
          const c = s.comments.find((x) => x.id === commentId && x.review_id === reviewId);
          if (!c) throw new ApiError(404, "Comment not found");
          if (c.user_id !== uid) throw new ApiError(403, "Is not comment owner");
          s.comments = s.comments.filter((x) => x.id !== commentId);
        }),
      );
    },
  },

  shelves: {
    overview() {
      return asUser((uid) =>
        save((s) => {
          const order = (x: GetShelf) => (x.is_default ? DEFAULT_SHELVES.indexOf(x.name as ShelfDefault) : 10);
          const shelves = [...shelvesOf(s, uid)].sort((a, b) => order(a) - order(b) || a.created_at.localeCompare(b.created_at) || a.id - b.id);
          return { shelves: shelves.map((sh) => shelfWithBooks(s, uid, sh)) };
        }),
      );
    },
    get(shelfId) {
      return asUser((uid) => save((s) => shelfWithBooks(s, uid, ownShelf(s, uid, shelfId))));
    },
    create(name) {
      return asUser((uid) =>
        save((s) => {
          const clean = name.trim();
          if (!clean) throw new ApiError(422, "Name is required");
          if (isDefaultShelfName(clean) || shelvesOf(s, uid).some((x) => x.name.toLowerCase() === clean.toLowerCase())) {
            throw new ApiError(409, "Shelf with this name already exists");
          }
          const shelf: GetShelf = { id: newId(s), user_id: uid, username: usernameOf(uid), name: clean, is_default: false, visibility: "public", created_at: now() };
          s.shelves.push(shelf);
          return shelf;
        }),
      );
    },
    rename(shelfId, name) {
      return asUser((uid) =>
        save((s) => {
          const shelf = ownShelf(s, uid, shelfId);
          if (shelf.is_default) throw new ApiError(400, "Default shelves can not be changed");
          const clean = name.trim();
          if (shelvesOf(s, uid).some((x) => x.id !== shelfId && x.name.toLowerCase() === clean.toLowerCase())) {
            throw new ApiError(409, "Shelf with this name already exists");
          }
          shelf.name = clean;
        }),
      );
    },
    setVisibility(shelfId, visibility) {
      return asUser((uid) =>
        save((s) => {
          ownShelf(s, uid, shelfId).visibility = visibility;
        }),
      );
    },
    remove(shelfId) {
      return asUser((uid) =>
        save((s) => {
          const shelf = ownShelf(s, uid, shelfId);
          if (shelf.is_default) throw new ApiError(400, "Default shelves can not be changed");
          s.items = s.items.filter((i) => i.shelf_id !== shelfId);
          s.shelves = s.shelves.filter((x) => x.id !== shelfId);
        }),
      );
    },
    addToShelf(shelfId, workId) {
      return asUser((uid) =>
        save((s) => {
          const shelf = ownShelf(s, uid, shelfId);
          if (s.items.some((i) => i.shelf_id === shelf.id && i.work_id === workId)) throw new ApiError(409, "Work is already added to shelf");
          addItem(s, shelf.id, workId);
        }),
      );
    },
    removeFromShelf(shelfId, workId) {
      return asUser((uid) =>
        save((s) => {
          const shelf = ownShelf(s, uid, shelfId);
          if (shelf.is_default) {
            setStatus(s, uid, workId, null);
            return;
          }
          s.items = s.items.filter((i) => !(i.shelf_id === shelf.id && i.work_id === workId));
        }),
      );
    },
    statuses() {
      return asUser((uid) =>
        save((s) => {
          const out: Record<number, ShelfDefault> = {};
          for (const shelf of shelvesOf(s, uid).filter((x) => x.is_default)) {
            for (const i of s.items.filter((x) => x.shelf_id === shelf.id)) out[i.work_id] = shelf.name as ShelfDefault;
          }
          return out;
        }),
      );
    },
    state(workId) {
      return asUser((uid) => save((s) => workState(s, uid, workId)));
    },
    setStatus(workId, status) {
      return asUser((uid) =>
        save((s) => {
          setStatus(s, uid, workId, status);
          return workState(s, uid, workId);
        }),
      );
    },
  },

  progress: {
    current(workId) {
      return asUser((uid) => save((s) => progressOf(s, uid, workId)));
    },
    setPage(workId, page, note = null) {
      return asUser((uid) =>
        save((s) => {
          if (statusItem(s, uid, workId)?.status !== "currently_reading") setStatus(s, uid, workId, "currently_reading");
          const p = progressOf(s, uid, workId)!;
          const today = localDay();
          const todayLog = p.logs.find((l) => l.log_date === today);
          const before = p.pages_read - (todayLog?.pages_read ?? 0);
          const pages = Math.min(page, p.total_pages ?? page) - before;
          if (pages <= 0) throw new ApiError(422, "pages must be greater than 0");
          if (todayLog) {
            const log = s.logs.find((l) => l.id === todayLog.id)!;
            Object.assign(log, { pages_read: pages, note: note ?? log.note, updated_at: now() });
          } else {
            s.logs.push({ id: newId(s), user_id: uid, username: usernameOf(uid), period_id: p.period.id, pages_read: pages, log_date: today, note, created_at: now(), updated_at: null });
          }
          const finished = p.total_pages !== null && before + pages >= p.total_pages;
          if (finished) setStatus(s, uid, workId, "read");
          return { progress: progressOf(s, uid, workId), finished };
        }),
      );
    },
    finish(workId) {
      return asUser((uid) =>
        save((s) => {
          setStatus(s, uid, workId, "read");
        }),
      );
    },
    pace(workId) {
      return asUser((uid) => {
        const p = progressOf(db(), uid, workId);
        if (!p || !p.total_pages || !p.pages_read) return null;
        const elapsed = Math.max(1, Math.floor((Date.now() - new Date(p.period.started_at).getTime()) / 86_400_000) + 1);
        const perDay = p.pages_read / elapsed;
        const remaining = Math.max(p.total_pages - p.pages_read, 0);
        const finish = new Date(Date.now() + Math.ceil(remaining / perDay) * 86_400_000);
        return { pages_per_day: Math.round(perDay * 100) / 100, pages_remaining: remaining, projected_finish_date: localDay(finish) };
      });
    },
  },

  goals: {
    list() {
      return asUser((uid) => db().goals.filter((g) => g.user_id === uid).sort((a, b) => b.year - a.year));
    },
    progress(year) {
      return asUser((uid) =>
        save((s) => ({ goal: s.goals.find((g) => g.user_id === uid && g.year === year) ?? null, year, read_count: readCount(s, uid, year) })),
      );
    },
    save(year, targetCount) {
      return asUser((uid) =>
        save((s) => {
          if (targetCount < 1) throw new ApiError(422, "target_count must be at least 1");
          const existing = s.goals.find((g) => g.user_id === uid && g.year === year);
          if (existing) {
            existing.target_count = targetCount;
            return existing;
          }
          const goal = { id: newId(s), user_id: uid, username: usernameOf(uid), year, target_count: targetCount, created_at: now() };
          s.goals.push(goal);
          return goal;
        }),
      );
    },
    remove(goalId) {
      return asUser((uid) =>
        save((s) => {
          s.goals = s.goals.filter((g) => !(g.id === goalId && g.user_id === uid));
        }),
      );
    },
  },

  submissions: {
    create(body) {
      return asUser((uid) =>
        save((s) => {
          const sub: GetLibrarianSubmission = {
            id: newId(s),
            submitted_by_id: uid,
            submitted_by_username: usernameOf(uid),
            ...body,
            status: "pending",
            reviewed_by_id: null,
            reviewed_by_username: null,
            reviewed_at: null,
            resulting_work_id: null,
            resulting_work_title: null,
            created_at: now(),
          };
          s.submissions.push(sub);
          return sub;
        }),
      );
    },
  },

  goodreads: {
    async importCsv(file) {
      const text = await file.text();
      const rows = parseGoodreadsCsv(text);
      if (rows === null) return fail(400, "Invalid Goodreads CSV file");
      return asUser((uid) =>
        save((s) => {
          let imported = 0;
          let skipped = 0;
          const unmatched: GetGoodreadsImportRow[] = [];
          for (const row of rows) {
            const work = seedWorks.find((w) => bookMatches(w, row.title, true));
            if (!work) {
              const r: GetGoodreadsImportRow = { id: newId(s), title: row.title, author_name: row.author, isbn: row.isbn, status: "unmatched", submission_id: null, created_at: now() };
              s.importRows.push(r);
              unmatched.push(r);
              continue;
            }
            if (statusItem(s, uid, work.id)) {
              skipped += 1;
              continue;
            }
            setStatus(s, uid, work.id, row.status);
            const item = statusItem(s, uid, work.id)!.item;
            if (row.status === "read" && row.dateRead) {
              const p = s.periods.find((x) => x.shelf_item_id === item.id);
              if (p) p.started_at = p.finished_at = new Date(`${row.dateRead}T20:00:00+05:00`).toISOString();
            }
            for (const name of row.shelves) {
              let shelf = shelvesOf(s, uid).find((x) => !x.is_default && x.name.toLowerCase() === name.toLowerCase());
              if (!shelf) {
                shelf = { id: newId(s), user_id: uid, username: usernameOf(uid), name, is_default: false, visibility: "public", created_at: now() };
                s.shelves.push(shelf);
              }
              if (!s.items.some((i) => i.shelf_id === shelf!.id && i.work_id === work.id)) addItem(s, shelf.id, work.id);
            }
            if (row.rating || row.review) {
              s.reviews.push({
                id: newId(s),
                user_id: uid,
                username: usernameOf(uid),
                work_id: work.id,
                work_title: work.canonical_title,
                rating: row.rating,
                text: row.review,
                contains_spoiler: false,
                created_at: now(),
                updated_at: null,
              });
            }
            imported += 1;
          }
          return { total_rows: rows.length, imported_count: imported, skipped_count: skipped, unmatched };
        }),
      );
    },
    rows() {
      return asUser(() => [...db().importRows].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id));
    },
    submitRow(rowId) {
      return asUser((uid) =>
        save((s) => {
          const row = s.importRows.find((r) => r.id === rowId);
          if (!row) throw new ApiError(404, "Import row not found");
          if (row.status === "submitted") throw new ApiError(409, "Row already submitted");
          const sub: GetLibrarianSubmission = {
            id: newId(s),
            submitted_by_id: uid,
            submitted_by_username: usernameOf(uid),
            title: row.title,
            language: "uz",
            author_name: row.author_name,
            isbn: row.isbn,
            cover_url: null,
            status: "pending",
            reviewed_by_id: null,
            reviewed_by_username: null,
            reviewed_at: null,
            resulting_work_id: null,
            resulting_work_title: null,
            created_at: now(),
          };
          s.submissions.push(sub);
          Object.assign(row, { status: "submitted", submission_id: sub.id });
          return row;
        }),
      );
    },
  },
};
