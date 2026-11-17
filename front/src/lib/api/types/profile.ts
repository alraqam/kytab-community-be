/** identity/profile, follow, feed, blocked_users schemas */
import type { ISODateTime } from "./common";

export type ProfileVisibility = "public" | "private" | "followers_only";

export interface GetProfile {
  user_id: number;
  username: string | null;
  fullname: string | null;
  bio: string | null;
  avatar: string | null;
  favorite_genres: string[] | null;
  links: string[] | null;
  visibility: ProfileVisibility;
  created_at: ISODateTime;
}

export interface UpdateProfile {
  fullname: string | null;
  bio: string | null;
  favorite_genres: string[] | null;
  links: string[] | null;
}

export interface GetFollow {
  id: number;
  follower_id: number;
  follower_username: string | null;
  followed_id: number;
  followed_username: string | null;
}

export type FeedItemType = "review" | "club";

export interface FeedItem {
  type: FeedItemType;
  created_at: ISODateTime;
  actor_id: number | null;
  actor_username: string | null;
  club_id: number | null;
  club_name: string | null;
  review_id: number | null;
  work_id: number | null;
  work_title: string | null;
  rating: number | null;
  body: string | null;
  /** Review items: the author marked the review as containing spoilers. */
  contains_spoiler?: boolean;
}
