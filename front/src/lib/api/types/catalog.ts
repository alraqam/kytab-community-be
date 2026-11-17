/** catalog/books/schemas */
import type { ISODateTime } from "./common";

export interface GetGenre {
  id: number;
  name: string;
  slug: string;
}

export interface GetAuthor {
  id: number;
  name: string;
  bio: string | null;
  photo_url: string | null;
}

export interface GetSeries {
  id: number;
  name: string;
}

export interface GetWork {
  id: number;
  canonical_title: string;
  description: string | null;
  primary_language: string | null;
  cover_url: string | null;
  /** Average of the review ratings; null without ratings. */
  average_rating?: number | null;
  ratings_count?: number;
  authors: GetAuthor[];
  genres: GetGenre[];
  series: GetSeries[];
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetEdition {
  id: number;
  work_id: number;
  work_title: string | null;
  title: string;
  language: string;
  publisher: string | null;
  published_year: number | null;
  pages_count: number | null;
  isbn: string | null;
  cover_url: string | null;
  google_books_id: string;
  open_library_id: string;
  is_primary: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}
