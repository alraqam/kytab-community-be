/**
 * Phase 6 (library and catalog). First the backend mirrors that were not in
 * library.ts / catalog.ts yet, then the view models the screens use. View
 * models are put together by the adapters from several endpoints.
 */
import type { ClubType } from "./clubs";
import type { ISODateTime } from "./common";
import type { GetAuthor, GetEdition, GetSeries, GetWork } from "./catalog";
import type {
  GetProgressLog,
  GetReadingGoal,
  GetReadingPeriod,
  GetReview,
  GetShelf,
  GetShelfItem,
  ShelfDefault,
} from "./library";

/* ---------- backend mirrors ---------- */

/** library/reviews GetReviewLike */
export interface GetReviewLike {
  id: number;
  user_id: number;
  username: string | null;
  review_id: number;
}

/** catalog/librarian CreateLibrarianSubmission (POST /submission/) */
export interface CreateLibrarianSubmission {
  title: string;
  language: string;
  author_name: string;
  isbn: string | null;
  cover_url: string | null;
}

/** catalog/librarian GetLibrarianSubmission */
export interface GetLibrarianSubmission {
  id: number;
  submitted_by_id: number | null;
  submitted_by_username: string | null;
  title: string;
  language: string;
  author_name: string;
  isbn: string | null;
  cover_url: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_by_id: number | null;
  reviewed_by_username: string | null;
  reviewed_at: ISODateTime | null;
  resulting_work_id: number | null;
  resulting_work_title: string | null;
  created_at: ISODateTime;
}

/** library/goodreads_import GetGoodreadsImportRow */
export interface GetGoodreadsImportRow {
  id: number;
  title: string;
  author_name: string;
  isbn: string | null;
  status: "unmatched" | "submitted";
  submission_id: number | null;
  created_at: ISODateTime;
}

/** library/goodreads_import GoodreadsImportReport */
export interface GoodreadsImportReport {
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  unmatched: GetGoodreadsImportRow[];
}

/* ---------- catalog view models ---------- */

export type BookSort = "popular" | "rating" | "newest" | "title";

export interface BookListParams {
  q?: string;
  /** Genre slug. */
  genre?: string;
  sort?: BookSort;
  page?: number;
  size?: number;
  /** "Boshqa kitoblarni izlash": also bring the next Open Library results for `q`. */
  more?: boolean;
}

/** Average, number of ratings and how many of each star (index 0 = 1★ … 4 = 5★). */
export interface RatingSummary {
  average: number | null;
  count: number;
  distribution: [number, number, number, number, number];
}

export interface BookListItem {
  work: GetWork;
  rating: number | null;
  ratings_count: number;
}

export interface BookListResult {
  items: BookListItem[];
  page: number;
  total_items: number;
  has_next_page: boolean;
  /** A search that Open Library can still add books to ("Boshqa kitoblarni izlash"). */
  can_search_more: boolean;
}

export interface BookDetail {
  work: GetWork;
  /** Primary edition (page count, year, publisher), if the catalog has one. */
  edition: GetEdition | null;
  rating: RatingSummary;
  /** Readers who have the book on a shelf. */
  shelved_count: number | null;
}

/** "Klublarda hozir o'qilmoqda" row. */
export interface ClubReadingBook {
  work: GetWork;
  club_count: number;
}

/** A club reading a given book (K-Book sidebar). */
export interface ClubReadingWork {
  club_id: number;
  name: string;
  club_type: ClubType;
  member_count: number;
  cover: string | null;
  cover_tone: number | null;
  /** "2-bosqich" when the club has a schedule. */
  stage_label: string | null;
}

export interface AuthorPage {
  author: GetAuthor;
  works: BookListItem[];
  series: GetSeries[];
}

export interface SeriesPage {
  series: GetSeries;
  /** In reading order (backend sorts by sequence_number). */
  works: BookListItem[];
}

/* ---------- reviews ---------- */

export type ReviewSort = "newest" | "most_liked";

export interface ReviewListParams {
  sort?: ReviewSort;
  /** 1–5: only reviews whose rating falls in that star (4.5 counts as 4). */
  stars?: number | null;
}

export interface ReviewView extends GetReview {
  likes_count: number;
  liked_by_me: boolean;
  comments_count: number;
}

/* ---------- shelves and progress ---------- */

/** Personal reading progress on one book (also used by the club progress sync). */
export interface ReadingProgress {
  work_id: number;
  shelf_id: number;
  shelf_item_id: number;
  period: GetReadingPeriod;
  /** Sum of the daily logs in this period. */
  pages_read: number;
  /** From the shelf item's edition; null when unknown. */
  total_pages: number | null;
  /** 0–100, null without a page count. */
  percent: number | null;
  logs: GetProgressLog[];
}

/** Result of logging progress. `finished` = the backend closed the period and moved the book to "Read". */
export interface ProgressUpdate {
  progress: ReadingProgress | null;
  finished: boolean;
}

/** One book on a shelf, with what the shelf screens show. */
export interface ShelfBook {
  item: GetShelfItem;
  work: GetWork;
  pages: number | null;
  /** The user's exclusive status for this work (any default shelf). */
  status: ShelfDefault | null;
  my_rating: number | null;
  /** Last finish date (reading periods), for "O'qiganman · 2026" and the yearly goal. */
  read_at: ISODateTime | null;
  progress: { pages_read: number; total: number | null; percent: number | null } | null;
  /** A club of the user that is reading this book now. */
  club_name: string | null;
}

export interface ShelfWithBooks {
  shelf: GetShelf;
  books: ShelfBook[];
}

export interface MyLibrary {
  shelves: ShelfWithBooks[];
}

/** The signed-in user's relation to one work (K-Book). */
export interface WorkLibraryState {
  status: ShelfDefault | null;
  /** Item on the default (status) shelf. */
  item: GetShelfItem | null;
  /** Custom shelves that contain the work. */
  custom_shelf_ids: number[];
  progress: ReadingProgress | null;
  my_review: GetReview | null;
}

export interface GoalProgress {
  goal: GetReadingGoal | null;
  year: number;
  read_count: number;
}
