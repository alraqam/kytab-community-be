/**
 * Shared shapes. Datetimes arrive as ISO strings; `date` fields as "YYYY-MM-DD".
 * Mirrors backend/src/backend/core/schemas.py and catalog/books/schemas/__init__.py.
 */
export type ISODateTime = string;
export type ISODate = string;

/** core/schemas.py ErrorResponse */
export interface ErrorResponse {
  detail: string;
}

/** PageRequest */
export interface PageRequest {
  page?: number;
  size?: number;
}

/** PageResult[T] */
/** Largest page the backend returns (MAX_PAGE_SIZE). */
export const CATALOG_PAGE_MAX = 200;

export interface PageResult<T> {
  items: T[];
  page: number;
  size: number;
  total_items: number;
  total_pages: number;
  has_next_page: boolean;
}

/** BookSearchPage: a page of /books/ results plus whether `more=true` can still bring Open Library books. */
export interface BookSearchPage<T> extends PageResult<T> {
  can_search_more: boolean;
}
