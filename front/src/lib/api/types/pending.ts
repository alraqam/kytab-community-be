/**
 * Shapes for features the backend does not have yet (see CLAUDE.md
 * "Decisions on backend gaps"). They are served by the mock adapter in both
 * modes until the endpoints exist; field names follow backend conventions so
 * the switch is a rename at most.
 */
import type { GetClub, ClubType } from "./clubs";
import type { ISODateTime } from "./common";

/* ---------- discovery ---------- */

export type ClubSort = "popular" | "newest" | "most_active";
export type ClubSizeFilter = "any" | "lt20" | "20to100" | "gt100";

export interface ClubDiscoveryParams {
  q?: string;
  /** Empty = both open and closed. Secret clubs are never listed. */
  types?: Extract<ClubType, "public" | "private">[];
  genres?: string[]; // genre slugs
  languages?: string[]; // "uz" | "ru" | "en"
  size?: ClubSizeFilter;
  activeThisWeek?: boolean;
  /** Only clubs the current user is a member of ("Mening klublarim"); includes secret ones. */
  mine?: boolean;
  sort?: ClubSort;
  page?: number;
  size_per_page?: number;
}

/** Book a club is reading now, enough for a card. */
export interface ClubCardBook {
  work_id: number;
  title: string;
  author: string | null;
  cover_url: string | null;
}

/** GetClub plus what a discovery card shows. */
export interface ClubCard extends GetClub {
  current_book: ClubCardBook | null;
  /** Language codes ("uz", "ru", "en") behind the free-text `language`. */
  language_codes: string[];
  active_this_week: boolean;
  /** Gradient 1–8 picked at creation when there is no cover image. */
  cover_tone: number | null;
}

export interface FacetCount {
  value: string;
  count: number;
}

export interface ClubDiscoveryResult {
  items: ClubCard[];
  page: number;
  size: number;
  total_items: number;
  total_pages: number;
  /** Counts for the filter sidebar (over the whole catalog, ignoring that facet). */
  facets: {
    types: FacetCount[];
    languages: FacetCount[];
  };
}

/* ---------- joining ---------- */

/** Extra club settings: join question (pending backend). */
export interface ClubJoinSettings {
  club_id: number;
  join_question: string | null;
}

/** The current user's relation to a club, for choosing the join button. */
export type ClubRelation = "member" | "pending" | "none";

/* ---------- invite links ---------- */

export type InviteLinkStatus = "active" | "expired" | "revoked" | "used_up";

export interface InviteLink {
  id: number;
  code: string;
  club_id: number;
  created_by_id: number;
  created_by_username: string | null;
  created_by_fullname: string | null;
  uses: number;
  max_uses: number | null;
  expires_at: ISODateTime | null;
  revoked_at: ISODateTime | null;
  created_at: ISODateTime;
  status: InviteLinkStatus;
}

export interface CreateInviteLink {
  /** Days until expiry; null = never. */
  expires_in_days: number | null;
  max_uses: number | null;
}

/** What /davra/t/[code] needs to render, resolved from a code. */
export interface InviteLanding {
  link: InviteLink;
  club: ClubCard;
  join_question: string | null;
  /** Stage the club is on, e.g. { current: 2, total: 4 }. */
  progress: { current: number; total: number } | null;
  member_names: string[];
}

/* ---------- staff tools (phase 9) ---------- */

/**
 * What a complaint points at, for the moderation queue. GetComplaint only has
 * object_type/object_id. [pending backend: content excerpt, author and club]
 */
export interface ComplaintTarget {
  /** Short text of the reported content (post/review/comment body, club description, @user). */
  excerpt: string | null;
  /** Author of the content, club owner, or the reported user. */
  user_id: number | null;
  username: string | null;
  club_id: number | null;
  club_name: string | null;
  /** Page in the app where the content can be opened. */
  href: string | null;
}
