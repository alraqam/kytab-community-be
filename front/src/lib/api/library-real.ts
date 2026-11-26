/**
 * `api.library` over the FastAPI backend. Screens get view models, so this
 * file joins several endpoints per call.
 */
import { starBucket } from "@/lib/library/catalog";
import { STATUS_ORDER } from "@/lib/library/labels";
import { ApiError, request, tokens } from "./http";
import type { LibraryApi } from "./library-contract";
import { CATALOG_PAGE_MAX, type BookSearchPage, type PageResult } from "./types";
import type {
  AuthUser,
  BookListItem,
  ClubReadingBook,
  ClubReadingWork,
  GetAuthor,
  GetEdition,
  GetGoodreadsImportRow,
  GetLibrarianSubmission,
  GetMembership,
  GetProgressLog,
  GetReadingGoal,
  GetReadingPace,
  GetReadingPeriod,
  GetReadingSession,
  GetReview,
  GetReviewComment,
  GetReviewLike,
  GetSeries,
  GetShelf,
  GetShelfItem,
  GetWork,
  GoodreadsImportReport,
  RatingSummary,
  ReadingProgress,
  ShelfBook,
  ShelfDefault,
  WorkLibraryState,
} from "./types";

/* ---------- small cached reads ---------- */

let meCache: { token: string | null; id: Promise<number> } | null = null;

/** Signed-in user id (cached per access token). */
function meId(): Promise<number> {
  if (!meCache || meCache.token !== tokens.access) {
    const id = request<AuthUser>("/auth/me").then((u) => u.id);
    id.catch(() => (meCache = null));
    meCache = { token: tokens.access, id };
  }
  return meCache.id;
}

const workCache = new Map<number, Promise<GetWork>>();
function getWork(workId: number): Promise<GetWork> {
  let p = workCache.get(workId);
  if (!p) {
    p = request<GetWork>(`/works/${workId}`);
    p.catch(() => workCache.delete(workId));
    workCache.set(workId, p);
  }
  return p;
}

async function primaryEdition(workId: number): Promise<GetEdition | null> {
  const list = await request<GetEdition[]>(`/works/${workId}/edition`).catch(() => [] as GetEdition[]);
  return list.find((e) => e.is_primary) ?? list[0] ?? null;
}

const editionPages = (editionId: number | null) =>
  editionId ? request<GetEdition>(`/editions/${editionId}`).then((e) => e.pages_count, () => null) : Promise.resolve(null);

function summarize(reviews: GetReview[]): RatingSummary {
  const rated = reviews.filter((r) => r.rating != null);
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of rated) distribution[starBucket(r.rating!) - 1] += 1;
  const avg = rated.length ? rated.reduce((a, r) => a + r.rating!, 0) / rated.length : null;
  return { average: avg === null ? null : Math.round(avg * 10) / 10, count: rated.length, distribution };
}

/** Reviews are open to guests; signed-in users also get `liked_by_me`. */
const reviewsOf = (workId: number, query?: Record<string, string>) => request<GetReview[]>(`/works/${workId}/reviews/`, { query });

/** GetWork carries its rating summary, so lists need no extra requests. */
function withRatings(works: GetWork[]): BookListItem[] {
  return works.map((work) => ({
    work,
    rating: work.average_rating == null ? null : Math.round(work.average_rating * 10) / 10,
    ratings_count: work.ratings_count ?? 0,
  }));
}

/* ---------- shelves ---------- */

interface ShelfData {
  shelves: GetShelf[];
  items: GetShelfItem[];
}

async function shelfData(): Promise<ShelfData> {
  const shelves = await request<GetShelf[]>("/shelf/my");
  const lists = await Promise.all(shelves.map((s) => request<GetShelfItem[]>(`/shelf/${s.id}/item/my`)));
  return { shelves, items: lists.flat() };
}

const sortShelves = (shelves: GetShelf[]) => {
  const order = (s: GetShelf) => (s.is_default ? STATUS_ORDER.indexOf(s.name as ShelfDefault) : 10);
  return [...shelves].sort((a, b) => order(a) - order(b) || a.created_at.localeCompare(b.created_at) || a.id - b.id);
};

function statusOf(data: ShelfData, workId: number): { item: GetShelfItem; status: ShelfDefault } | null {
  for (const shelf of data.shelves.filter((s) => s.is_default)) {
    const item = data.items.find((i) => i.shelf_id === shelf.id && i.work_id === workId);
    if (item) return { item, status: shelf.name as ShelfDefault };
  }
  return null;
}

const defaultShelf = (data: ShelfData, name: ShelfDefault) => {
  const s = data.shelves.find((x) => x.is_default && x.name === name);
  if (!s) throw new ApiError(404, "Shelf not found");
  return s;
};

async function myActivity(): Promise<{ periods: GetReadingPeriod[]; logs: GetProgressLog[] }> {
  const uid = await meId();
  const [periods, logs] = await Promise.all([
    request<GetReadingPeriod[]>(`/${uid}/periods`),
    request<GetProgressLog[]>(`/${uid}/progress`),
  ]);
  return { periods, logs };
}

async function progressFrom(data: ShelfData, activity: { periods: GetReadingPeriod[]; logs: GetProgressLog[] }, workId: number): Promise<ReadingProgress | null> {
  const st = statusOf(data, workId);
  if (!st || st.status !== "currently_reading") return null;
  const period = activity.periods.find((p) => p.shelf_item_id === st.item.id && !p.finished_at);
  if (!period) return null;
  const logs = activity.logs.filter((l) => l.period_id === period.id).sort((a, b) => a.log_date.localeCompare(b.log_date));
  const pagesRead = logs.reduce((a, l) => a + l.pages_read, 0);
  const total = await editionPages(st.item.edition_id);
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

async function workState(workId: number): Promise<WorkLibraryState> {
  const [data, activity, reviews, uid] = await Promise.all([shelfData(), myActivity(), reviewsOf(workId), meId()]);
  const st = statusOf(data, workId);
  const mine = reviews.filter((r) => r.user_id === uid).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    status: st?.status ?? null,
    item: st?.item ?? null,
    custom_shelf_ids: data.shelves
      .filter((s) => !s.is_default && data.items.some((i) => i.shelf_id === s.id && i.work_id === workId))
      .map((s) => s.id),
    progress: await progressFrom(data, activity, workId),
    my_review: mine[0] ?? null,
  };
}

const itemPath = (item: { shelf_id: number; id: number }) => `/shelf/${item.shelf_id}/item/${item.id}`;

async function addItem(shelfId: number, workId: number): Promise<GetShelfItem> {
  const edition = await primaryEdition(workId);
  return request<GetShelfItem>(`/shelf/${shelfId}/item/`, { method: "POST", body: { work_id: workId, edition_id: edition?.id ?? null } });
}

async function startPeriod(item: GetShelfItem): Promise<GetReadingPeriod> {
  return request<GetReadingPeriod>(`${itemPath(item)}/period/`, { method: "POST" });
}

async function setStatus(workId: number, status: ShelfDefault | null): Promise<void> {
  const data = await shelfData();
  const st = statusOf(data, workId);
  if (st?.status === status) return;
  if (status === null) {
    if (st) await request(itemPath(st.item), { method: "DELETE" });
    return;
  }
  const target = defaultShelf(data, status);
  if (status === "currently_reading" || status === "read") {
    const item = st?.item ?? (await addItem(target.id, workId));
    const { periods } = await myActivity();
    let active = periods.find((p) => p.shelf_item_id === item.id && !p.finished_at);
    // Starting a period moves the item to "currently reading" (backend).
    if (!active) active = await startPeriod(item);
    if (status === "read") {
      const reading = defaultShelf(data, "currently_reading");
      await request(`/shelf/${reading.id}/item/${item.id}/period/${active.id}`, { method: "PUT" });
    }
    return;
  }
  // Moving keeps the item's reading periods and logs.
  if (st) await request(`${itemPath(st.item)}/move`, { method: "PUT", body: { shelf_id: target.id } });
  else await addItem(target.id, workId);
}

/** Clubs of the user that are reading something now: work id → club name. */
async function clubsReadingNow(): Promise<Map<number, string>> {
  const memberships = await request<GetMembership[]>("/membership/").catch(() => [] as GetMembership[]);
  const sessions = await Promise.all(
    memberships.map((m) =>
      request<GetReadingSession[]>(`/clubs/${m.club_id}/sessions/active`).then(
        (list) => list.map((s) => [s.work_id, m.club_name ?? s.club_name ?? ""] as const),
        () => [],
      ),
    ),
  );
  return new Map(sessions.flat().filter(([, name]) => name));
}

/* ---------- the adapter ---------- */

export const realLibraryApi: LibraryApi = {
  books: {
    async list({ q, genre, sort = "popular", page = 1, size = 10, more = false }) {
      const term = q?.trim();
      // The backend searches (title, author, ISBN, series), filters by genre, sorts and pages.
      // /books/ also brings Open Library results when the catalog has few matches; `more` asks for the next ones.
      const result = await request<BookSearchPage<GetWork> | PageResult<GetWork>>(term ? "/books/" : "/works/", {
        query: { q: term || undefined, genre: genre || undefined, sort, page, size, more: (term && more) || undefined },
      });
      return {
        items: withRatings(result.items),
        page: result.page,
        total_items: result.total_items,
        has_next_page: result.has_next_page,
        can_search_more: "can_search_more" in result && result.can_search_more,
      };
    },
    async get(workId) {
      const [work, edition, reviews, shelved] = await Promise.all([
        getWork(workId),
        primaryEdition(workId),
        reviewsOf(workId),
        request<{ shelved_count: number }>(`/works/${workId}/shelved-count`, { auth: false }).catch(() => null),
      ]);
      return { work, edition, rating: summarize(reviews), shelved_count: shelved?.shelved_count ?? null };
    },
    async similar(workId, limit = 3) {
      const [work, page] = await Promise.all([
        getWork(workId),
        request<PageResult<GetWork>>("/works/", { query: { sort: "popular", size: CATALOG_PAGE_MAX } }),
      ]);
      const all = page.items;
      const score = (w: GetWork) =>
        (w.authors.some((a) => work.authors.some((b) => a.id === b.id)) ? 2 : 0) +
        w.genres.filter((g) => work.genres.some((x) => x.id === g.id)).length;
      const top = all
        .filter((w) => w.id !== workId && score(w) > 0)
        .sort((a, b) => score(b) - score(a) || a.id - b.id)
        .slice(0, limit);
      return withRatings(top);
    },
    readingInClubs: (limit) => request<ClubReadingBook[]>("/clubs/books-reading-now", { query: { limit }, auth: false }),
    clubsReading: (workId) => request<ClubReadingWork[]>(`/works/${workId}/clubs`, { auth: false }),
  },

  authors: {
    async page(authorId) {
      const [author, works] = await Promise.all([
        request<GetAuthor>(`/authors/${authorId}`),
        request<GetWork[]>(`/authors/${authorId}/works`),
      ]);
      const series = works.flatMap((w) => w.series).filter((s, i, arr) => arr.findIndex((x) => x.id === s.id) === i);
      return { author, works: withRatings(works), series };
    },
  },

  series: {
    async page(seriesId) {
      const [series, works] = await Promise.all([
        request<GetSeries>(`/series/${seriesId}`),
        request<GetWork[]>(`/series/${seriesId}/works`),
      ]);
      return { series, works: withRatings(works) };
    },
  },

  reviews: {
    async list(workId, { sort = "newest", stars = null } = {}) {
      const reviews = await reviewsOf(workId, { order_by: sort === "most_liked" ? "-likes_count" : "-created_at" });
      const filtered = stars ? reviews.filter((r) => r.rating != null && starBucket(r.rating) === stars) : reviews;
      return filtered.map((r) => ({ ...r, likes_count: r.likes_count ?? 0, liked_by_me: r.liked_by_me ?? false, comments_count: r.comments_count ?? 0 }));
    },
    summary: (workId) => reviewsOf(workId).then(summarize),
    create: (workId, body) => request<GetReview>(`/works/${workId}/reviews/`, { method: "POST", body }),
    async update(workId, reviewId, body) {
      await request(`/works/${workId}/reviews/${reviewId}`, { method: "PUT", body });
    },
    async remove(workId, reviewId) {
      await request(`/works/${workId}/reviews/${reviewId}`, { method: "DELETE" });
    },
    async like(workId, reviewId) {
      await request(`/works/${workId}/reviews/${reviewId}/likes/`, { method: "POST" });
    },
    async unlike(workId, reviewId) {
      const base = `/works/${workId}/reviews/${reviewId}/likes`;
      const [likes, uid] = await Promise.all([request<GetReviewLike[]>(`${base}/`), meId()]);
      const mine = likes.find((l) => l.user_id === uid);
      if (mine) await request(`${base}/${mine.id}`, { method: "DELETE" });
    },
    comments: (workId, reviewId) => request<GetReviewComment[]>(`/works/${workId}/reviews/${reviewId}/comments/`),
    addComment: (workId, reviewId, text) =>
      request<GetReviewComment>(`/works/${workId}/reviews/${reviewId}/comments/`, { method: "POST", body: { text } }),
    async updateComment(workId, reviewId, commentId, text) {
      await request(`/works/${workId}/reviews/${reviewId}/comments/${commentId}`, { method: "PUT", body: { text } });
    },
    async removeComment(workId, reviewId, commentId) {
      await request(`/works/${workId}/reviews/${reviewId}/comments/${commentId}`, { method: "DELETE" });
    },
  },

  shelves: {
    async overview() {
      const [data, activity, clubs] = await Promise.all([shelfData(), myActivity(), clubsReadingNow()]);
      const workIds = [...new Set(data.items.map((i) => i.work_id))];
      const works = new Map(
        (await Promise.all(workIds.map((id) => getWork(id).catch(() => null)))).filter((w): w is GetWork => !!w).map((w) => [w.id, w]),
      );
      const ratings = new Map(
        (await request<GetReview[]>("/reviews/my").catch(() => [] as GetReview[])).filter((r) => r.rating != null).map((r) => [r.work_id, r.rating] as const),
      );
      const progress = new Map(
        await Promise.all(workIds.map(async (id) => [id, await progressFrom(data, activity, id)] as const)),
      );
      const book = (item: GetShelfItem): ShelfBook | null => {
        const work = works.get(item.work_id);
        if (!work) return null;
        const st = statusOf(data, item.work_id);
        const finished = st ? activity.periods.filter((p) => p.shelf_item_id === st.item.id && p.finished_at).map((p) => p.finished_at!) : [];
        const p = progress.get(item.work_id) ?? null;
        return {
          item,
          work,
          pages: p?.total_pages ?? null,
          status: st?.status ?? null,
          my_rating: ratings.get(item.work_id) ?? null,
          read_at: finished.sort().at(-1) ?? null,
          progress: p ? { pages_read: p.pages_read, total: p.total_pages, percent: p.percent } : null,
          club_name: st?.status === "currently_reading" ? (clubs.get(item.work_id) ?? null) : null,
        };
      };
      return {
        shelves: sortShelves(data.shelves).map((shelf) => ({
          shelf,
          books: data.items
            .filter((i) => i.shelf_id === shelf.id)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map(book)
            .filter((b): b is ShelfBook => b !== null),
        })),
      };
    },
    async get(shelfId) {
      const all = await realLibraryApi.shelves.overview();
      const found = all.shelves.find((s) => s.shelf.id === shelfId);
      if (!found) throw new ApiError(404, "Shelf not found");
      return found;
    },
    create: (name) => request<GetShelf>("/shelf/", { method: "POST", body: { name: name.trim() } }),
    async rename(shelfId, name) {
      await request(`/shelf/${shelfId}`, { method: "PUT", body: { name: name.trim() } });
    },
    async setVisibility(shelfId, visibility) {
      await request(`/shelf/${shelfId}/visibility`, { method: "PUT", body: { visibility } });
    },
    async remove(shelfId) {
      await request(`/shelf/${shelfId}`, { method: "DELETE" });
    },
    async addToShelf(shelfId, workId) {
      await addItem(shelfId, workId);
    },
    async removeFromShelf(shelfId, workId) {
      const items = await request<GetShelfItem[]>(`/shelf/${shelfId}/item/my`);
      const item = items.find((i) => i.work_id === workId);
      if (item) await request(itemPath(item), { method: "DELETE" });
    },
    async statuses() {
      const data = await shelfData();
      const out: Record<number, ShelfDefault> = {};
      for (const shelf of data.shelves.filter((s) => s.is_default)) {
        for (const i of data.items.filter((x) => x.shelf_id === shelf.id)) out[i.work_id] = shelf.name as ShelfDefault;
      }
      return out;
    },
    state: workState,
    async setStatus(workId, status) {
      await setStatus(workId, status);
      return workState(workId);
    },
  },

  progress: {
    async current(workId) {
      const [data, activity] = await Promise.all([shelfData(), myActivity()]);
      return progressFrom(data, activity, workId);
    },
    async setPage(workId, page, note = null) {
      let p = await realLibraryApi.progress.current(workId);
      if (!p) {
        await setStatus(workId, "currently_reading");
        p = await realLibraryApi.progress.current(workId);
      }
      if (!p) throw new ApiError(409, "Reading period could not be started");
      // The backend keeps one log per day and adds new pages to it, so send only the pages since the last mark.
      const before = p.pages_read;
      const pages = Math.min(page, p.total_pages ?? page) - before;
      if (pages <= 0) throw new ApiError(422, "pages must be greater than 0");
      await request(`/shelf/${p.shelf_id}/item/${p.shelf_item_id}/period/${p.period.id}/progress/`, {
        method: "POST",
        body: { pages, note: note ?? null },
      });
      const finished = p.total_pages !== null && before + pages >= p.total_pages;
      return { progress: finished ? null : await realLibraryApi.progress.current(workId), finished };
    },
    async finish(workId) {
      const p = await realLibraryApi.progress.current(workId);
      if (p) await request(`/shelf/${p.shelf_id}/item/${p.shelf_item_id}/period/${p.period.id}`, { method: "PUT" });
      else await setStatus(workId, "read");
    },
    async pace(workId) {
      const p = await realLibraryApi.progress.current(workId);
      if (!p) return null;
      return request<GetReadingPace>(`/shelf/${p.shelf_id}/item/${p.shelf_item_id}/period/${p.period.id}/progress/pace`).catch(() => null);
    },
  },

  goals: {
    list: () => request<GetReadingGoal[]>("/reading_goal/").then((l) => l.sort((a, b) => b.year - a.year)),
    async progress(year) {
      const [goals, data, activity] = await Promise.all([request<GetReadingGoal[]>("/reading_goal/"), shelfData(), myActivity()]);
      const workOf = new Map(data.items.map((i) => [i.id, i.work_id]));
      const works = new Set(
        activity.periods
          .filter((p) => p.finished_at && new Date(p.finished_at).getFullYear() === year && workOf.has(p.shelf_item_id))
          .map((p) => workOf.get(p.shelf_item_id)),
      );
      return { goal: goals.find((g) => g.year === year) ?? null, year, read_count: works.size };
    },
    async save(year, targetCount) {
      const goals = await request<GetReadingGoal[]>("/reading_goal/");
      const existing = goals.find((g) => g.year === year);
      if (!existing) return request<GetReadingGoal>("/reading_goal/", { method: "POST", body: { year, target_count: targetCount } });
      await request(`/reading_goal/${existing.id}`, { method: "PUT", body: { target_count: targetCount } });
      return { ...existing, target_count: targetCount };
    },
    async remove(goalId) {
      await request(`/reading_goal/${goalId}`, { method: "DELETE" });
    },
  },

  submissions: {
    create: (body) => request<GetLibrarianSubmission>("/submission/", { method: "POST", body }),
  },

  goodreads: {
    importCsv(file) {
      const form = new FormData();
      form.append("file", file);
      return request<GoodreadsImportReport>("/library/goodreads-import/", { method: "POST", body: form });
    },
    rows: () => request<GetGoodreadsImportRow[]>("/library/goodreads-import/rows"),
    submitRow: (rowId) => request<GetGoodreadsImportRow>(`/library/goodreads-import/rows/${rowId}/submit`, { method: "POST" }),
  },
};
