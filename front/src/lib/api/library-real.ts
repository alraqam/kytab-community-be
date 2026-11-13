/**
 * `api.library` over the FastAPI backend. Screens get view models, so this
 * file joins several endpoints per call. Gaps are marked [pending backend]:
 * the clubs-reading counts are served by the mock adapter, the rest are
 * worked around here (and cost extra requests until the backend helps).
 */
import { mockLibraryApi } from "@/lib/mocks/library";
import { localDay, sortBooks, starBucket } from "@/lib/library/catalog";
import { STATUS_ORDER } from "@/lib/library/labels";
import { ApiError, request, tokens } from "./http";
import type { LibraryApi } from "./library-contract";
import type {
  AuthUser,
  BookListItem,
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

/** Reviews need a signed-in user on the backend; guests get an empty list. [pending backend: public read] */
const reviewsOf = (workId: number, query?: Record<string, string>) =>
  request<GetReview[]>(`/works/${workId}/reviews/`, { query }).catch((e) => {
    if (e instanceof ApiError && e.status === 401) return [] as GetReview[];
    throw e;
  });

/** [pending backend] GetWork has no rating summary, so lists cost one request per book. */
async function withRatings(works: GetWork[]): Promise<BookListItem[]> {
  const summaries = await Promise.all(works.map((w) => reviewsOf(w.id).then(summarize, () => null)));
  return works.map((work, i) => ({ work, rating: summaries[i]?.average ?? null, ratings_count: summaries[i]?.count ?? 0 }));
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
  // [pending backend] no endpoint moves an item between status shelves, so it is
  // removed and added again; its reading periods and logs are lost.
  if (st) await request(itemPath(st.item), { method: "DELETE" });
  await addItem(target.id, workId);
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
    async list({ q, genre, sort = "popular", page = 1, size = 10 }) {
      const term = q?.trim();
      // /books/ searches the catalog and falls back to Open Library on a miss.
      let works = term ? await request<GetWork[]>("/books/", { query: { q: term } }) : await request<GetWork[]>("/works/");
      if (genre) works = works.filter((w) => w.genres.some((g) => g.slug === genre));
      let ordered: GetWork[];
      let rated: BookListItem[] | null = null;
      if ((sort === "popular" || sort === "rating") && works.length <= 60) {
        // [pending backend] sorting by rating needs every book's ratings.
        rated = sortBooks(await withRatings(works), sort);
        ordered = rated.map((r) => r.work);
      } else {
        ordered = sortBooks(works.map((work) => ({ work, rating: null, ratings_count: 0 })), sort === "title" ? "title" : "newest").map((r) => r.work);
      }
      const slice = ordered.slice((page - 1) * size, page * size);
      const items = rated ? rated.slice((page - 1) * size, page * size) : await withRatings(slice);
      return { items, page, total_items: ordered.length, has_next_page: page * size < ordered.length };
    },
    async get(workId) {
      const [work, edition, reviews] = await Promise.all([getWork(workId), primaryEdition(workId), reviewsOf(workId)]);
      // [pending backend] no count of readers who shelved the book.
      return { work, edition, rating: summarize(reviews), shelved_count: null };
    },
    async similar(workId, limit = 3) {
      const [work, all] = await Promise.all([getWork(workId), request<GetWork[]>("/works/")]);
      const score = (w: GetWork) =>
        (w.authors.some((a) => work.authors.some((b) => a.id === b.id)) ? 2 : 0) +
        w.genres.filter((g) => work.genres.some((x) => x.id === g.id)).length;
      const top = all
        .filter((w) => w.id !== workId && score(w) > 0)
        .sort((a, b) => score(b) - score(a) || a.id - b.id)
        .slice(0, limit);
      return withRatings(top);
    },
    // [pending backend] "clubs reading now" counts per book.
    readingInClubs: (limit) => mockLibraryApi.books.readingInClubs(limit),
    // [pending backend] clubs reading a given book.
    clubsReading: (workId) => mockLibraryApi.books.clubsReading(workId),
  },

  authors: {
    async page(authorId) {
      const [author, works] = await Promise.all([
        request<GetAuthor>(`/authors/${authorId}`),
        request<GetWork[]>(`/authors/${authorId}/works`),
      ]);
      const series = works.flatMap((w) => w.series).filter((s, i, arr) => arr.findIndex((x) => x.id === s.id) === i);
      return { author, works: await withRatings(works), series };
    },
  },

  series: {
    async page(seriesId) {
      const [series, works] = await Promise.all([
        request<GetSeries>(`/series/${seriesId}`),
        request<GetWork[]>(`/series/${seriesId}/works`),
      ]);
      return { series, works: await withRatings(works) };
    },
  },

  reviews: {
    async list(workId, { sort = "newest", stars = null } = {}) {
      const [reviews, uid] = await Promise.all([
        reviewsOf(workId, { order_by: sort === "most_liked" ? "-likes_count" : "-created_at" }),
        meId().catch(() => null),
      ]);
      const filtered = stars ? reviews.filter((r) => r.rating != null && starBucket(r.rating) === stars) : reviews;
      // [pending backend] likes count, "liked by me" and comment count are not on GetReview.
      return Promise.all(
        filtered.map(async (r) => {
          const base = `/works/${workId}/reviews/${r.id}`;
          const [likes, comments] = await Promise.all([
            request<GetReviewLike[]>(`${base}/likes/`).catch(() => [] as GetReviewLike[]),
            request<GetReviewComment[]>(`${base}/comments/`).catch(() => [] as GetReviewComment[]),
          ]);
          return { ...r, likes_count: likes.length, liked_by_me: likes.some((l) => l.user_id === uid), comments_count: comments.length };
        }),
      );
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
      const [data, activity, uid, clubs] = await Promise.all([shelfData(), myActivity(), meId(), clubsReadingNow()]);
      const workIds = [...new Set(data.items.map((i) => i.work_id))];
      const works = new Map(
        (await Promise.all(workIds.map((id) => getWork(id).catch(() => null)))).filter((w): w is GetWork => !!w).map((w) => [w.id, w]),
      );
      // [pending backend] no "my reviews" endpoint: ratings of read books are looked up per book.
      const readIds = workIds.filter((id) => statusOf(data, id)?.status === "read");
      const ratings = new Map(
        await Promise.all(
          readIds.map(async (id) => {
            const mine = (await reviewsOf(id).catch(() => [] as GetReview[])).filter((r) => r.user_id === uid && r.rating != null);
            return [id, mine[0]?.rating ?? null] as const;
          }),
        ),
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
      const todayLog = p.logs.find((l) => l.log_date === localDay());
      const before = p.pages_read - (todayLog?.pages_read ?? 0);
      // The backend stores pages read per day; today's log is replaced.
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
