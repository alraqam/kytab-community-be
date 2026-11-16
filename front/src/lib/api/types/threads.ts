/** clubs/thread schemas */
import type { ISODateTime } from "./common";

export interface CreateThread {
  title: string;
}

export interface GetThread {
  id: number;
  session_id: number | null;
  milestone_id: number | null;
  is_general: boolean;
  title: string;
  created_by_id: number | null;
  created_by_username: string | null;
  is_locked: boolean;
  is_pinned: boolean;
  /** "Yakuniy" thread: bodies open only to members who finished the book. */
  is_final?: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface CreatePost {
  parent_post_id?: number | null;
  title: string;
  body: string;
  is_spoiler: boolean;
}

export interface UpdatePost {
  title?: string | null;
  body?: string | null;
  is_spoiler?: boolean | null;
}

export interface GetPost {
  id: number;
  thread_id: number;
  parent_post_id: number | null;
  author_id: number | null;
  author_username: string | null;
  title: string;
  body: string;
  is_spoiler: boolean;
  edited_at: ISODateTime | null;
  deleted_at: ISODateTime | null;
  created_at: ISODateTime;
}

/** Returned for gated posts: everything except the body. */
export type GetPostPartial = Omit<GetPost, "body">;

export type PostOrPartial = GetPost | GetPostPartial;

export function isFullPost(post: PostOrPartial): post is GetPost {
  return "body" in post;
}

export interface GetPostReaction {
  id: number;
  post_id: number;
  user_id: number | null;
  username: string | null;
  emoji: string;
}
