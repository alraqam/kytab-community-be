/** clubs/voting and clubs/events schemas */
import type { ISODateTime } from "./common";

export type VotingStatus = "active" | "closed";

export interface GetVotingPoll {
  id: number;
  club_id: number;
  club_name: string | null;
  created_by_id: number | null;
  created_by_username: string | null;
  title?: string | null;
  description?: string | null;
  closes_at: ISODateTime;
  status: VotingStatus;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetPollCandidate {
  id: number;
  poll_id: number;
  work_id: number;
  work_title: string | null;
}

export interface GetPollVote {
  id: number;
  poll_id: number;
  user_id: number;
  username: string | null;
  candidate_id: number;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetPollResult {
  candidate_id: number;
  work_id: number;
  work_title: string | null;
  vote_count: number;
}

export type RSVPStatus = "yes" | "no" | "maybe";

export interface CreateClubEvent {
  title: string;
  description: string | null;
  start_at: ISODateTime;
  end_at: ISODateTime;
  timezone: string;
  location_text: string | null;
  meeting_url: string | null;
}

export interface GetClubEvent extends CreateClubEvent {
  id: number;
  club_id: number;
  created_by_id: number | null;
  created_by_username: string | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetEventRSVP {
  id: number;
  event_id: number;
  user_id: number;
  username: string | null;
  response: RSVPStatus;
  created_at: ISODateTime;
}
