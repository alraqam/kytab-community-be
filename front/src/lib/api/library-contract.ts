import type {
  AuthorPage,
  BookDetail,
  BookListItem,
  BookListParams,
  BookListResult,
  ClubReadingBook,
  ClubReadingWork,
  CreateLibrarianSubmission,
  CreateReview,
  GetLibrarianSubmission,
  GetGoodreadsImportRow,
  GetReadingGoal,
  GetReadingPace,
  GetReview,
  GetReviewComment,
  GetShelf,
  GoalProgress,
  GoodreadsImportReport,
  MyLibrary,
  ProgressUpdate,
  RatingSummary,
  ReadingProgress,
  ReviewListParams,
  ReviewView,
  SeriesPage,
  ShelfDefault,
  ShelfVisibility,
  ShelfWithBooks,
  WorkLibraryState,
} from "./types";

/**
 * Phase 6: catalog, shelves, progress, reviews, goals, submissions and the
 * Goodreads import. Exposed as `api.library`. Methods return view models put
 * together from several backend endpoints, so screens stay simple.
 */
export interface LibraryApi {
  books: {
    /** Catalog with search, genre, sort and "Yana ko'rsatish" paging. Search misses go to Open Library (backend). */
    list(params: BookListParams): Promise<BookListResult>;
    get(workId: number): Promise<BookDetail>;
    /** Books that share a genre with this one. */
    similar(workId: number, limit?: number): Promise<BookListItem[]>;
    /** "Klublarda hozir o'qilmoqda". [pending backend] */
    readingInClubs(limit?: number): Promise<ClubReadingBook[]>;
    /** Clubs reading this book now. [pending backend] */
    clubsReading(workId: number): Promise<ClubReadingWork[]>;
  };
  authors: {
    page(authorId: number): Promise<AuthorPage>;
  };
  series: {
    page(seriesId: number): Promise<SeriesPage>;
  };
  reviews: {
    list(workId: number, params?: ReviewListParams): Promise<ReviewView[]>;
    summary(workId: number): Promise<RatingSummary>;
    create(workId: number, body: CreateReview): Promise<GetReview>;
    update(workId: number, reviewId: number, body: CreateReview): Promise<void>;
    remove(workId: number, reviewId: number): Promise<void>;
    like(workId: number, reviewId: number): Promise<void>;
    unlike(workId: number, reviewId: number): Promise<void>;
    comments(workId: number, reviewId: number): Promise<GetReviewComment[]>;
    addComment(workId: number, reviewId: number, text: string): Promise<GetReviewComment>;
    updateComment(workId: number, reviewId: number, commentId: number, text: string): Promise<void>;
    removeComment(workId: number, reviewId: number, commentId: number): Promise<void>;
  };
  shelves: {
    /** Every shelf of the signed-in user with its books (default ones first). */
    overview(): Promise<MyLibrary>;
    /** One shelf with its books (own shelves). */
    get(shelfId: number): Promise<ShelfWithBooks>;
    create(name: string): Promise<GetShelf>;
    rename(shelfId: number, name: string): Promise<void>;
    setVisibility(shelfId: number, visibility: ShelfVisibility): Promise<void>;
    remove(shelfId: number): Promise<void>;
    /** Puts the work on a custom shelf (a label; the status does not change). */
    addToShelf(shelfId: number, workId: number): Promise<void>;
    removeFromShelf(shelfId: number, workId: number): Promise<void>;
    /** Exclusive status of every work on the user's default shelves. */
    statuses(): Promise<Record<number, ShelfDefault>>;
    /** The user's relation to one work. */
    state(workId: number): Promise<WorkLibraryState>;
    /**
     * Sets the exclusive status (null = take it off the status shelves).
     * "currently_reading" starts a reading period; "read" closes it.
     */
    setStatus(workId: number, status: ShelfDefault | null): Promise<WorkLibraryState>;
  };
  /** Personal progress. The club page uses `current` / `setPage` to sync "Qayergacha o'qidim?". */
  progress: {
    current(workId: number): Promise<ReadingProgress | null>;
    /** Logs reaching `page` today (starts reading if needed). Pages can only go forward. */
    setPage(workId: number, page: number, note?: string | null): Promise<ProgressUpdate>;
    /** Closes the current period and moves the book to "Read". */
    finish(workId: number): Promise<void>;
    /** null when there is no page count or nothing logged yet. */
    pace(workId: number): Promise<GetReadingPace | null>;
  };
  goals: {
    list(): Promise<GetReadingGoal[]>;
    /** Goal and number of books finished in `year`. */
    progress(year: number): Promise<GoalProgress>;
    save(year: number, targetCount: number): Promise<GetReadingGoal>;
    remove(goalId: number): Promise<void>;
  };
  submissions: {
    create(body: CreateLibrarianSubmission): Promise<GetLibrarianSubmission>;
  };
  goodreads: {
    importCsv(file: File): Promise<GoodreadsImportReport>;
    rows(): Promise<GetGoodreadsImportRow[]>;
    submitRow(rowId: number): Promise<GetGoodreadsImportRow>;
  };
}
