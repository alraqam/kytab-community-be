/** library/shelf, progress, reviews, reading_goals schemas */
import type { ISODate, ISODateTime } from "./common";

export type ShelfVisibility = "public" | "private" | "followers_only";
export type ShelfDefault = "want_to_read" | "currently_reading" | "read" | "did_not_finish";

export interface GetShelf {
  id: number;
  user_id: number;
  username: string | null;
  name: string;
  is_default: boolean;
  visibility: ShelfVisibility;
  created_at: ISODateTime;
}

export interface GetShelfItem {
  id: number;
  shelf_id: number;
  work_id: number;
  work_title: string | null;
  edition_id: number | null;
  edition_title: string | null;
  created_at: ISODateTime;
}

export interface GetReadingPeriod {
  id: number;
  shelf_item_id: number;
  started_at: ISODateTime;
  finished_at: ISODateTime | null;
}

export interface GetProgressLog {
  id: number;
  user_id: number;
  username: string | null;
  period_id: number;
  pages_read: number;
  log_date: ISODate;
  note: string | null;
  created_at: ISODateTime;
  updated_at: ISODateTime | null;
}

export interface GetReadingPace {
  pages_per_day: number;
  pages_remaining: number;
  projected_finish_date: ISODate;
}

export interface CreateReview {
  rating: number | null;
  text: string | null;
  contains_spoiler: boolean;
}

export interface GetReview {
  id: number;
  user_id: number;
  username: string | null;
  work_id: number;
  work_title: string | null;
  rating: number | null;
  text: string | null;
  contains_spoiler: boolean;
  likes_count?: number;
  comments_count?: number;
  /** Always false for guests. */
  liked_by_me?: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime | null;
}

export interface GetReviewComment {
  id: number;
  user_id: number;
  username: string | null;
  review_id: number;
  text: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetReadingGoal {
  id: number;
  user_id: number;
  username: string | null;
  year: number;
  target_count: number;
  created_at: ISODateTime;
}
