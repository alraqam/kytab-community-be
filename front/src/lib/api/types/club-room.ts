/**
 * Club room (phases 3–5): shapes the screens need on top of the backend
 * schemas. Backend mirrors are marked with their schema name; the rest are
 * [pending backend] and served by the mock adapter in both modes.
 */
import type { GetJoinRequest } from "./clubs";
import type { ISODateTime } from "./common";

/* ---------- discussions ---------- */

/** Post body limit. [pending backend: the backend column is 512; the agreed limit is 2048] */
export const POST_BODY_MAX = 2048;
/** Thread title limit (backend String(100)). */
export const THREAD_TITLE_MAX = 100;

/** Where a new thread goes: the general area or a milestone of the active session. */
export interface CreateThreadTarget {
  title: string;
  /** null = Umumiy (general, never gated). */
  milestone: { sessionId: number; milestoneId: number } | null;
}

/* ---------- polls ---------- */

/** Poll title and description. [pending backend] */
export interface PollDetails {
  poll_id: number;
  title: string;
  description: string | null;
}

export interface CreatePoll {
  closes_at: ISODateTime;
  /** [pending backend] */
  title: string;
  /** [pending backend] */
  description: string | null;
  /** Books the moderator puts on the ballot right away. */
  work_ids: number[];
}

export type NominationStatus = "pending" | "approved" | "rejected";

/** A book a member proposed for the poll; approved ones become candidates. [pending backend] */
export interface PollNomination {
  id: number;
  poll_id: number;
  work_id: number;
  work_title: string | null;
  nominated_by_id: number;
  nominated_by_username: string | null;
  status: NominationStatus;
  /** Set once approved (the GetPollCandidate id). */
  candidate_id: number | null;
  created_at: ISODateTime;
}

/* ---------- events ---------- */

/** Personal event reminder. null = off. [pending backend] */
export interface EventReminder {
  event_id: number;
  minutes_before: number | null;
}

/** GET /clubs/{id}/events/{event_id}/rsvp/results */
export type RSVPResults = Partial<Record<"yes" | "no" | "maybe", number>>;

/* ---------- club settings ---------- */

/** Club toggles from K-Settings. [pending backend] */
export interface ClubSettings {
  club_id: number;
  ask_join_question: boolean;
  join_question: string | null;
  members_can_invite: boolean;
  spoiler_protection: boolean;
  members_only_discussions: boolean;
}

export type UpdateClubSettings = Partial<Omit<ClubSettings, "club_id">>;

/** Per-club notification level for the current member ("Xabarlar: haftalik"). [pending backend] */
export type ClubNotifyLevel = "all" | "weekly" | "important";

/* ---------- membership management ---------- */

/** A pending join request with the applicant's answer. [answer: pending backend] */
export interface ClubJoinRequest extends GetJoinRequest {
  answer: string | null;
}

/* ---------- reports ---------- */

export type ComplaintObjectType = "review" | "comment" | "post" | "club" | "user";
export type ComplaintCategory = "spam" | "abuse" | "inappropriate" | "other";
export type ComplaintStatus = "pending" | "reviewed" | "dismissed";

/** trust_safety CreateComplaint */
export interface CreateClubComplaint {
  object_type: ComplaintObjectType;
  object_id: number;
  category: ComplaintCategory;
  comment: string;
}

/** trust_safety GetComplaint (named apart from the staff-tools copy to keep exports unique). */
export interface GetClubComplaint {
  id: number;
  reporter_id: number;
  reporter_username: string | null;
  object_type: ComplaintObjectType;
  object_id: number;
  category: ComplaintCategory;
  comment: string | null;
  status: ComplaintStatus;
  is_escalated: boolean;
  resolved_by_id: number | null;
  resolved_by_username: string | null;
  created_at: ISODateTime;
  resolved_at: ISODateTime | null;
}

/** clubs/analytics ClubModerationSummary */
export interface ClubModerationSummary {
  pending_join_requests: number;
  pending_complaints: number;
  total_complaints: number;
}

/* ---------- people ---------- */

/** What lists need to show a member: name and handle. */
export interface PersonName {
  user_id: number;
  username: string | null;
  fullname: string | null;
  avatar: string | null;
}
