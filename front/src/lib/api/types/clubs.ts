/** clubs/clubs, club_membership, club_summary schemas */
import type { GetGenre } from "./catalog";
import type { ISODateTime } from "./common";

export type ClubType = "public" | "private" | "secret";

export interface CreateClub {
  name: string;
  description: string | null;
  opening_reason?: string | null;
}

export interface UpdateClub {
  name?: string | null;
  description?: string | null;
  club_type?: ClubType | null;
  language?: string | null;
  member_cap?: number | null;
  /** Gradient 1–8 shown when there is no cover image. */
  cover_tone?: number | null;
  /** Replaces all of the club's genres; [] clears them. */
  genre_ids?: number[] | null;
  /** "" removes the question. */
  join_question?: string | null;
  members_can_invite?: boolean | null;
}

export interface GetClub {
  id: number;
  name: string;
  description: string | null;
  club_type: ClubType;
  cover: string | null;
  /** Gradient 1–8 picked at creation when there is no cover image. */
  cover_tone?: number | null;
  language: string | null;
  join_question?: string | null;
  members_can_invite?: boolean;
  owner_id: number;
  owner_username: string | null;
  genres: GetGenre[];
  is_archived: boolean;
  member_cap: number;
  member_count: number;
  created_at: ISODateTime;
}

export interface ClubCurrentBook {
  session_id: number;
  work_id: number;
  title: string | null;
  deadline: ISODateTime;
}

export interface GetClubPreview {
  id: number;
  name: string;
  description: string | null;
  club_type: ClubType;
  member_count: number;
  join_question?: string | null;
  members_can_invite?: boolean;
  active_this_week?: boolean;
  current_books: ClubCurrentBook[];
}

export type MemberRole = "member" | "club_owner" | "club_moderator";
export type InvitationStatus = "pending" | "accepted" | "declined" | "expired";
export type JoinRequestStatus = "pending" | "accepted" | "rejected" | "expired" | "withdrawn";

export interface GetMembership {
  id: number;
  club_id: number;
  club_name: string | null;
  user_id: number;
  username: string | null;
  role: MemberRole;
  created_at: ISODateTime;
}

export interface GetInvitation {
  id: number;
  club_id: number;
  club_name: string | null;
  invited_by_id: number;
  invited_by_username: string | null;
  invited_user_id: number;
  invited_user_username: string | null;
  status: InvitationStatus;
  expires_at: ISODateTime;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetJoinRequest {
  id: number;
  club_id: number;
  club_name: string | null;
  user_id: number;
  username: string | null;
  status: JoinRequestStatus;
  /** Answer to the club's join question. */
  answer?: string | null;
  expires_at: ISODateTime;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetBlockedMember {
  id: number;
  user_id: number;
  username: string | null;
  club_id: number;
  club_name: string | null;
}
