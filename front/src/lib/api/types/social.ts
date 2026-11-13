/**
 * Phase 7 (feed, notifications, profiles): shapes the backend does not have yet.
 * Fields that the backend already returns keep its names; everything here is
 * served by the mock adapter (see lib/mocks/social.ts) and marked
 * [pending backend] in real.ts.
 */
import type { MemberRole } from "./clubs";
import type { ISODateTime } from "./common";
import type { GetNotification, NotificationCategory } from "./notifications";
import type { FeedItem } from "./profile";

/* ---------- home feed ---------- */

/** Backend FeedItem plus the spoiler flag reviews have (GetReview.contains_spoiler). [pending backend] */
export interface FeedItemView extends FeedItem {
  /** Absent from the real API; the UI then hides the review text until revealed. */
  contains_spoiler?: boolean;
  actor_fullname?: string | null;
}

interface ClubActivityBase {
  id: string;
  created_at: ISODateTime;
  club_id: number;
  club_name: string;
  actor_id: number | null;
  actor_username: string | null;
  actor_fullname: string | null;
}

/**
 * Club summaries for the home feed (FR-SOC-02). There is no backend endpoint
 * yet. Gated text never arrives: `body` is null when `locked` is true.
 * [pending backend]
 */
export type ClubActivityItem =
  | (ClubActivityBase & {
      kind: "thread";
      thread_id: number;
      thread_title: string;
      milestone_id: number | null;
      milestone_label: string | null;
      reply_count: number;
      participant_names: string[];
    })
  | (ClubActivityBase & {
      kind: "post";
      thread_id: number;
      thread_title: string;
      milestone_id: number | null;
      milestone_label: string | null;
      /** True when the viewer has not reached the milestone. */
      locked: boolean;
      /** Page the viewer must reach to read it ("276-betga yetganingizda ochiladi"). */
      unlock_page: number | null;
      body: string | null;
    })
  | (ClubActivityBase & {
      kind: "milestone_opened";
      milestone_id: number;
      milestone_label: string;
      /** The viewer already reached it. */
      reached: boolean;
      thread_count: number;
    })
  | (ClubActivityBase & {
      kind: "event";
      event_id: number;
      event_title: string;
      start_at: ISODateTime;
      going_count: number;
      /** Backend RSVPStatus. */
      my_rsvp: "yes" | "maybe" | "no" | null;
    })
  | (ClubActivityBase & {
      kind: "poll";
      poll_id: number;
      poll_title: string;
      candidate_count: number;
      closes_at: ISODateTime;
      voted: boolean;
    })
  | (ClubActivityBase & {
      kind: "finished";
      work_id: number;
      work_title: string;
      rating: number | null;
    });

export type ClubActivityKind = ClubActivityItem["kind"];

/** One of the viewer's clubs with where they are in its schedule. */
export interface MyClubProgress {
  club_id: number;
  club_name: string;
  role: MemberRole;
  work_id: number | null;
  work_title: string | null;
  milestone_label: string | null;
  /** 0–100 through the whole book, null when unknown. */
  progress: number | null;
}

/**
 * One book in the "Hozir o'qiyapsiz" card on the home hero. Club reads carry the stage
 * (milestone, its last page and date); personal reads only pages.
 */
export interface CurrentReading {
  /** null = a personal read (not in a club). */
  club_id: number | null;
  club_name: string | null;
  work_id: number;
  work_title: string;
  cover_url?: string | null;
  author: string | null;
  milestone_label: string | null;
  /** Last page of the current milestone (club reads). */
  target_page: number | null;
  target_date: string | null;
  /** Personal reads: pages read / total. */
  pages_read?: number | null;
  total_pages?: number | null;
  /** 0–100. */
  progress: number;
  /** Last progress update, for ordering personal reads. */
  updated_at?: string | null;
}

/** Home hero + sidebar. [pending backend: unread counts, personal progress] */
export interface HomeSummary {
  /**
   * The "O'qiyapman" shelf plus the books the user's clubs are reading, each book once, in
   * display order: club reads (with the club's stage) by nearest stage date, then the rest by
   * latest progress. Empty = no card.
   */
  reading: CurrentReading[];
  clubs: MyClubProgress[];
  new_posts: number;
  new_polls: number;
}

/* ---------- notifications ---------- */

/**
 * Backend notification plus what the design shows. The extra fields are
 * optional so real responses fit as they are. [pending backend: actor, gating]
 */
export interface NotificationView extends GetNotification {
  actor_id?: number | null;
  actor_username?: string | null;
  actor_fullname?: string | null;
  /** Milestone the referenced post belongs to ("3-bosqich"). */
  milestone_label?: string | null;
  /** The referenced post is past the viewer's progress; `body` is then null. */
  locked?: boolean;
  /** Quote under the title (reply text), when not locked. */
  quote?: string | null;
  /** Event start for the date tile. */
  starts_at?: ISODateTime | null;
}

/* ---------- notification settings ---------- */

/** Rows of the "Turlar va kanallar" table. */
export type NotificationRowKey =
  | "invites"
  | "mentions"
  | "replies"
  | "milestone_opened"
  | "milestone_deadline"
  | "events"
  | "polls"
  | "join_requests";

/**
 * Backend categories behind each row. Rows with no category yet are kept by
 * the mock store only. [pending backend: replies, milestone_opened, join_requests]
 */
export const NOTIFICATION_ROW_CATEGORIES: Record<NotificationRowKey, NotificationCategory[]> = {
  invites: ["club_invite", "join_approval"],
  mentions: ["mention"],
  replies: [],
  milestone_opened: ["discussion_prompt"],
  milestone_deadline: ["milestone_date_reached"],
  events: ["event_reminder"],
  polls: ["poll_opening", "poll_closing"],
  join_requests: [],
};

export interface ChannelSet {
  in_app: boolean;
  email: boolean;
  push: boolean;
}

export type ClubNotificationMode = "all" | "digest" | "muted";

export interface ClubNotificationSetting {
  club_id: number;
  club_name: string;
  role: MemberRole;
  member_count: number | null;
  mode: ClubNotificationMode;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface NotificationSettings {
  muted_all: boolean;
  /** [pending backend] */
  quiet_hours: { enabled: boolean; start: string; end: string };
  channels: Record<NotificationRowKey, ChannelSet>;
  clubs: ClubNotificationSetting[];
  digest: {
    frequency: "daily" | "weekly";
    /** 0 = Monday … 6 = Sunday. [pending backend] */
    day: Weekday;
    /** "HH:MM". [pending backend] */
    time: string;
  };
}

/* ---------- profiles and follows ---------- */

/** Counters on the profile hero (subset of backend GetUserAnalytics). */
export interface ProfileStats {
  club_count: number | null;
  current_year_books_read: number;
  current_year_goal_target: number | null;
  reviews_written: number;
  followers_count: number;
  following_count: number;
}

export interface ProfileClub {
  club_id: number;
  club_name: string;
  role: MemberRole;
}

export interface ProfileReading {
  work_id: number;
  work_title: string;
  author: string | null;
  club_id: number | null;
  club_name: string | null;
  milestone_label: string | null;
  progress: number | null;
}

export interface ProfileBook {
  work_id: number;
  work_title: string;
  author: string | null;
}

export type ProfileActivity =
  | {
      id: string;
      kind: "reply";
      created_at: ISODateTime;
      club_id: number;
      club_name: string;
      thread_id: number;
      thread_title: string;
      milestone_label: string | null;
      locked: boolean;
      unlock_page: number | null;
      body: string | null;
    }
  | {
      id: string;
      kind: "finished";
      created_at: ISODateTime;
      work_id: number;
      work_title: string;
      rating: number | null;
    }
  | {
      id: string;
      kind: "joined";
      created_at: ISODateTime;
      club_id: number;
      club_name: string;
    };

/** Everything below the profile hero. [pending backend: all but own clubs] */
export interface ProfileOverview {
  clubs: ProfileClub[];
  reading: ProfileReading[];
  finished: ProfileBook[];
  finished_total: number;
  activity: ProfileActivity[];
}

/** A person in a followers / following list. */
export interface FollowUser {
  user_id: number;
  username: string | null;
  fullname: string | null;
  bio: string | null;
  /** The viewer's relation to this person. */
  follow_state: FollowState;
}

/** Public profiles: none → following. Followers-only and private: none → requested → following after approval. [pending backend] */
export type FollowState = "none" | "requested" | "following";

/** Someone asking to follow the signed-in user. [pending backend] */
export interface FollowRequest {
  id: number;
  user_id: number;
  username: string | null;
  fullname: string | null;
  created_at: ISODateTime;
}

/** Why a profile cannot be shown in full. */
export type ProfileAccess = "full" | "followers_only" | "private" | "blocked";
