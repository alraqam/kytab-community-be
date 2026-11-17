/** clubs/reading_session schemas */
import type { ISODate, ISODateTime } from "./common";

export type ReadingSessionStatus = "active" | "completed";
export type MilestoneBoundaryType = "page" | "chapter" | "percent";

export interface CreateReadingSession {
  work_id: number;
  deadline: ISODateTime;
}

export interface GetReadingSession {
  id: number;
  club_id: number;
  club_name: string | null;
  work_id: number;
  work_title: string | null;
  deadline: ISODateTime;
  status: ReadingSessionStatus;
  created_by_id: number | null;
  created_by_username: string | null;
  completed_at: ISODateTime | null;
  created_at: ISODateTime;
}

export interface CreateMilestone {
  label: string;
  boundary_type: MilestoneBoundaryType;
  boundary_value: number;
  target_date: ISODate;
  order_index: number;
}

export type UpdateMilestone = Partial<CreateMilestone>;

export interface GetMilestone {
  id: number;
  session_id: number;
  label: string;
  boundary_type: MilestoneBoundaryType;
  /** Upper boundary of the segment (e.g. last page). */
  boundary_value: number;
  target_date: ISODate;
  order_index: number;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetMilestoneProgress {
  id: number;
  session_id: number;
  milestone_id: number;
  milestone_label: string | null;
  user_id: number;
  username: string | null;
  is_finished: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetDiscussionPrompt {
  id: number;
  milestone_id: number;
  milestone_label: string | null;
  created_by_id: number | null;
  created_by_username: string | null;
  text: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}
