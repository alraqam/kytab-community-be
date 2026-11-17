/**
 * Staff tools (Phase 9): catalog/librarian, trust_safety/complaint and audit_log,
 * identity/users (admin), clubs/clubs (admin), analytics and administration schemas.
 */
import type { UserRole } from "./auth";
import type { ClubType, GetClub } from "./clubs";
import type { ISODateTime, PageRequest } from "./common";
import type { GetLibrarianSubmission } from "./books";
import type { ComplaintCategory, ComplaintObjectType, ComplaintStatus } from "./club-room";

export type { GetLibrarianSubmission };

/* ---------- librarian ---------- */

export type LibrarianSubmissionStatus = "pending" | "approved" | "rejected";

export interface LibrarianSubmissionFilter {
  q?: string;
  status?: LibrarianSubmissionStatus;
}

export interface CreateWork {
  canonical_title: string;
  description: string | null;
  primary_language: string | null;
}

export type UpdateWork = Partial<CreateWork>;

export interface CreateAuthor {
  name: string;
  bio: string | null;
  photo_url: string | null;
}

export type UpdateAuthor = Partial<CreateAuthor>;

export interface CreateSeries {
  name: string;
}

export type UpdateSeries = Partial<CreateSeries>;

export interface CreateGenre {
  name: string;
  slug: string;
}

export type UpdateGenre = Partial<CreateGenre>;

export interface AddAuthorToWork {
  work_id: number;
  author_id: number;
  order?: number | null;
}

export interface AddGenreToWork {
  work_id: number;
  genre_id: number;
}

export interface AddWorkToSeries {
  work_id: number;
  series_id: number;
  sequence_number?: number | null;
}

/* ---------- reports (complaints) ---------- */

export interface GetComplaint {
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

export interface ComplaintFilter extends PageRequest {
  q?: string;
  object_type?: ComplaintObjectType;
  category?: ComplaintCategory;
  status?: ComplaintStatus;
  /** Any of these statuses (sent comma-separated). */
  status__in?: ComplaintStatus[];
  is_escalated?: boolean;
  /** Filed at or after this moment. */
  created_at__gte?: ISODateTime;
  /** Complaints about this club or posts in its threads. */
  club_id?: number;
}

/* ---------- admin: users and clubs ---------- */

export interface UserFilter extends PageRequest {
  /** Username or email; a numeric id is matched exactly. */
  q?: string;
  /** Exact match on the backend. */
  username?: string;
  role?: UserRole;
  is_active?: boolean;
}

export interface GetAdminClub extends GetClub {
  opening_reason: string | null;
  platform_manager_id: number | null;
  platform_manager_username: string | null;
}

export interface ClubFilter extends PageRequest {
  q?: string;
  club_type?: ClubType;
  is_archived?: boolean;
  platform_manager_id?: number;
  /** true = clubs without a platform moderator. */
  platform_manager_id__isnull?: boolean;
}

export interface GetPlatformManagerLoad {
  manager_id: number;
  username: string;
  active_clubs: number;
}

export interface AssignUnassignedClubsResult {
  assigned: number;
}

/* ---------- analytics ---------- */

export interface MonthlyCount {
  /** "YYYY-MM" */
  month: string;
  count: number;
}

export interface GetPlatformClubAnalytics {
  total_clubs: number;
  active_clubs: number;
  archived_clubs: number;
  public_clubs: number;
  private_clubs: number;
  secret_clubs: number;
  total_memberships: number;
  clubs_created_by_month: MonthlyCount[];
}

export interface SignupsByMonth {
  month: string;
  signups: number;
}

export interface GetPlatformUserAnalytics {
  total_users: number;
  active_users: number;
  verified_users: number;
  admin_count: number;
  moderator_count: number;
  librarian_count: number;
  weekly_active_users: number;
  monthly_active_users: number;
  signups_by_month: SignupsByMonth[];
}

/* ---------- feature flags ---------- */

export interface GetFeatureFlag {
  id: number;
  created_by_id: number | null;
  created_by_username: string | null;
  key: string;
  name: string;
  description: string | null;
  is_enabled: boolean;
  rollout_percentage: number;
  created_at: ISODateTime;
}

export interface CreateFeatureFlag {
  key: string;
  name: string;
  description: string | null;
  rollout_percentage: number;
}

export type UpdateFeatureFlag = Partial<Omit<CreateFeatureFlag, "key">>;

export interface FeatureFlagFilter {
  q?: string;
  is_enabled?: boolean;
}

/* ---------- announcements ---------- */

export interface GetAnnouncement {
  id: number;
  created_by_id: number | null;
  created_by_username: string | null;
  title: string;
  body: string;
  is_published: boolean;
  published_at: ISODateTime | null;
  created_at: ISODateTime;
}

export interface CreateAnnouncement {
  title: string;
  body: string;
}

export type UpdateAnnouncement = Partial<CreateAnnouncement>;

export interface AnnouncementFilter {
  q?: string;
  is_published?: boolean;
}

/* ---------- audit log ---------- */

export type AuditLogAction =
  | "complaint_resolved"
  | "complaint_dismissed"
  | "complaint_content_removed"
  | "complaint_target_warned"
  | "complaint_target_suspended"
  | "complaint_target_banned"
  | "complaint_escalated"
  | "club_archived"
  | "club_unarchived"
  | "club_content_viewed"
  | "club_manager_assigned"
  | "announcement_created"
  | "announcement_updated"
  | "announcement_published"
  | "announcement_unpublished"
  | "announcement_deleted"
  | "feature_flag_created"
  | "feature_flag_updated"
  | "feature_flag_enabled"
  | "feature_flag_disabled"
  | "feature_flag_deleted"
  | "user_role_updated"
  | "user_activity_updated"
  | "user_deleted";

export interface GetAuditLog {
  id: number;
  actor_id: number | null;
  actor_username: string | null;
  action: AuditLogAction;
  object_type: string;
  object_id: number;
  details: string | null;
  created_at: ISODateTime;
}

export interface AuditLogFilter extends PageRequest {
  actor_id?: number;
  action?: AuditLogAction;
  object_type?: string;
  object_id?: number;
}

/* ---------- request bodies (identity/users, catalog, complaint, clubs) ---------- */

export interface UpdateUserRole {
  role: UserRole;
}

export interface UpdateUserActivity {
  is_active: boolean;
}

/** trust_safety WarnComplaintTarget (max 500 chars). */
export interface WarnComplaintTarget {
  message: string;
}

export interface MergeWork {
  source_work_id: number;
}

export interface SetLibrarianSubmissionWork {
  resulting_work_id: number;
}

export interface AssignPlatformManager {
  user_id: number;
}

/** catalog/books CreateEdition */
export interface CreateEdition {
  work_id: number;
  title: string;
  language: string;
  google_books_id: string;
  open_library_id: string;
  publisher: string | null;
  published_year: number | null;
  pages_count: number | null;
  isbn: string | null;
  cover_url: string | null;
}

export type UpdateEdition = Partial<Omit<CreateEdition, "work_id" | "google_books_id" | "open_library_id">> & {
  is_primary?: boolean | null;
};
