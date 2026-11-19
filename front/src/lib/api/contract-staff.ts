import type {
  AnnouncementFilter,
  AuditLogFilter,
  ClubFilter,
  ComplaintFilter,
  ComplaintTarget,
  CreateAnnouncement,
  CreateAuthor,
  CreateFeatureFlag,
  CreateGenre,
  CreateSeries,
  CreateWork,
  FeatureFlagFilter,
  GetAdminClub,
  GetAdminUser,
  GetAnnouncement,
  GetAuditLog,
  GetAuthor,
  GetComplaint,
  GetFeatureFlag,
  GetGenre,
  GetLibrarianSubmission,
  GetPlatformClubAnalytics,
  GetPlatformManagerLoad,
  GetPlatformUserAnalytics,
  GetSeries,
  GetWork,
  LibrarianSubmissionFilter,
  UpdateAnnouncement,
  UpdateAuthor,
  UpdateFeatureFlag,
  UpdateGenre,
  UpdateSeries,
  UpdateWork,
  UserFilter,
  UserRole,
  PageResult,
} from "./types";

/** CRUD plus linking to works, shared by authors, series and genres. */
interface CatalogEntityApi<T, C, U> {
  list(q?: string): Promise<T[]>;
  create(body: C): Promise<T>;
  update(id: number, body: U): Promise<void>;
  remove(id: number): Promise<void>;
  /** Works linked to this entity. */
  works(id: number): Promise<GetWork[]>;
  link(id: number, workId: number): Promise<void>;
  unlink(id: number, workId: number): Promise<void>;
}

/**
 * Phase 9: staff tools. Exposed as `api.staff`. Permissions follow the backend:
 * librarian = librarian role only (admins may read the submission queue); complaints, users (lookup + suspend), clubs,
 * analytics and announcements = admin or platform moderator; roles, deleting
 * users, managers, feature flags and the audit log = admin only.
 */
export interface StaffApi {
  librarian: {
    submissions(filter?: LibrarianSubmissionFilter): Promise<GetLibrarianSubmission[]>;
    /**
     * Approves a pending submission. With `workId` it is linked to that catalog work; without it
     * the backend creates the book from the submission. The reader gets a notification linking to it.
     */
    approve(submissionId: number, workId?: number): Promise<void>;
    reject(submissionId: number): Promise<void>;
    /** Links an approved submission to the catalog work made from it. */
    setWork(submissionId: number, workId: number): Promise<void>;
    works: {
      list(q?: string): Promise<GetWork[]>;
      create(body: CreateWork): Promise<GetWork>;
      update(workId: number, body: UpdateWork): Promise<void>;
      remove(workId: number): Promise<void>;
      /** Moves everything from `sourceWorkId` into `targetWorkId` and deletes the source. */
      merge(targetWorkId: number, sourceWorkId: number): Promise<GetWork>;
    };
    authors: CatalogEntityApi<GetAuthor, CreateAuthor, UpdateAuthor>;
    series: Omit<CatalogEntityApi<GetSeries, CreateSeries, UpdateSeries>, "link"> & {
      link(seriesId: number, workId: number, sequence?: number | null): Promise<void>;
    };
    genres: CatalogEntityApi<GetGenre, CreateGenre, UpdateGenre>;
  };
  complaints: {
    list(filter?: ComplaintFilter): Promise<PageResult<GetComplaint>>;
    /** Excerpt, author and club of the reported content. */
    target(complaint: GetComplaint): Promise<ComplaintTarget>;
    resolve(id: number): Promise<void>;
    dismiss(id: number): Promise<void>;
    /** Deletes the reported content and resolves the complaint. */
    removeContent(id: number): Promise<void>;
    warn(id: number, message: string): Promise<void>;
    suspend(id: number): Promise<void>;
    ban(id: number): Promise<void>;
  };
  users: {
    list(filter?: UserFilter): Promise<PageResult<GetAdminUser>>;
    get(userId: number): Promise<GetAdminUser>;
    setRole(userId: number, role: UserRole): Promise<void>;
    setActive(userId: number, isActive: boolean): Promise<void>;
    remove(userId: number): Promise<void>;
  };
  clubs: {
    /** Platform moderators only get the clubs assigned to them. */
    list(filter?: ClubFilter): Promise<PageResult<GetAdminClub>>;
    assigned(): Promise<GetAdminClub[]>;
    get(clubId: number): Promise<GetAdminClub>;
    archive(clubId: number): Promise<void>;
    unarchive(clubId: number): Promise<void>;
    managers(): Promise<GetPlatformManagerLoad[]>;
    assignUnassigned(): Promise<number>;
    setManager(clubId: number, userId: number): Promise<void>;
  };
  analytics: {
    users(): Promise<GetPlatformUserAnalytics>;
    clubs(): Promise<GetPlatformClubAnalytics>;
  };
  flags: {
    list(filter?: FeatureFlagFilter): Promise<GetFeatureFlag[]>;
    create(body: CreateFeatureFlag): Promise<GetFeatureFlag>;
    update(id: number, body: UpdateFeatureFlag): Promise<void>;
    setEnabled(id: number, enabled: boolean): Promise<void>;
    remove(id: number): Promise<void>;
  };
  announcements: {
    list(filter?: AnnouncementFilter): Promise<GetAnnouncement[]>;
    create(body: CreateAnnouncement): Promise<GetAnnouncement>;
    update(id: number, body: UpdateAnnouncement): Promise<void>;
    setPublished(id: number, published: boolean): Promise<void>;
    remove(id: number): Promise<void>;
  };
  audit: {
    list(filter?: AuditLogFilter): Promise<PageResult<GetAuditLog>>;
  };
}

/** Public reads for the main app (no staff role needed). */
export interface PlatformApi {
  /** Published announcements, newest first (no auth). */
  announcements(): Promise<GetAnnouncement[]>;
  /** Feature flags evaluated for the signed-in user. */
  flags(): Promise<Record<string, boolean>>;
}
