import type {
  AuthUser,
  ClubCard,
  ClubDiscoveryParams,
  ClubDiscoveryResult,
  ClubJoinSettings,
  ClubRelation,
  CreateClub,
  CreateInviteLink,
  GetEdition,
  GetGenre,
  GetInvitation,
  GetJoinRequest,
  InviteLanding,
  InviteLink,
  UpdateClub,
  DocumentType,
  GetConsent,
  GetLegalDocument,
  OAuthProvider,
  ResetPassword,
  GetClubPreview,
  GetClub,
  GetMembership,
  GetProfile,
  GetWork,
  LoginCredentials,
  LoginResult,
  PageRequest,
  PageResult,
  Token,
  TwoFactorVerify,
  UserRegister,
} from "./types";
import type { ActivitiesApi, ClubAdminApi, SessionsApi, ThreadsApi } from "./contract-club";
import type { LibraryApi } from "./library-contract";
import type { AccountApi } from "./contract-account";
import type { PlatformApi, StaffApi } from "./contract-staff";
import type {
  ClubActivityItem,
  FeedItemView,
  FollowRequest,
  FollowState,
  FollowUser,
  HomeSummary,
  NotificationSettings,
  NotificationView,
  ProfileOverview,
  ProfileStats,
} from "./types/social";

/**
 * The API surface the UI talks to. Both adapters (real HTTP and mocks)
 * implement it, so screens never know which one is active.
 * Each phase extends this with the endpoints it needs.
 */
export interface Api {
  auth: {
    login(credentials: LoginCredentials): Promise<LoginResult>;
    verifyTwoFactor(body: TwoFactorVerify): Promise<Token>;
    /** Sign in with a provider ID token (Google / Apple). */
    oauth(provider: OAuthProvider, idToken: string): Promise<LoginResult>;
    register(body: UserRegister): Promise<void>;
    logout(): Promise<void>;
    me(): Promise<AuthUser>;
    /** Token from the link in the verification email. */
    verifyEmail(token: string): Promise<void>;
    /** Always succeeds (the backend does not reveal whether the email exists). */
    forgotPassword(email: string): Promise<void>;
    /** Sends the verification link again. Always succeeds, like forgotPassword. */
    resendVerification(email: string): Promise<void>;
    resetPassword(body: ResetPassword): Promise<void>;
  };
  legal: {
    /** Current versions of the legal documents (open to guests). */
    currentDocuments(type?: DocumentType): Promise<GetLegalDocument[]>;
    myConsents(): Promise<GetConsent[]>;
    consent(documentId: number): Promise<GetConsent>;
  };
  profile: {
    mine(): Promise<GetProfile>;
    get(userId: number): Promise<GetProfile>;
  };
  clubs: {
    listPublic(): Promise<GetClub[]>;
    preview(clubId: number): Promise<GetClubPreview>;
    /** Catalog search with filters, sort and pagination. [pending backend: most filters] */
    discover(params: ClubDiscoveryParams): Promise<ClubDiscoveryResult>;
    /** One club as a card. 404 for secret clubs the user is not in. */
    get(clubId: number): Promise<ClubCard>;
    create(body: CreateClub): Promise<GetClub>;
    update(clubId: number, body: UpdateClub): Promise<void>;
    uploadCover(clubId: number, file: File): Promise<void>;
    /** [pending backend] */
    setGenres(clubId: number, genreIds: number[]): Promise<void>;
    /** Gradient 1–8 for the club mark when there is no image. [pending backend] */
    setCoverTone(clubId: number, tone: number): Promise<void>;
    /** Join an open club. */
    join(clubId: number): Promise<GetMembership>;
    /** Ask to join a closed club. `answer` replies to the join question. [answer: pending backend] */
    requestJoin(clubId: number, answer?: string): Promise<GetJoinRequest>;
    /** Member, pending request, or none. [pending backend: pending requests] */
    relation(clubId: number): Promise<ClubRelation>;
    /** [pending backend] */
    joinSettings(clubId: number): Promise<ClubJoinSettings>;
    myMemberships(): Promise<GetMembership[]>;
    members(clubId: number): Promise<GetMembership[]>;
  };
  /** Shareable invite links (/davra/t/[code]). [pending backend: all] */
  invites: {
    list(clubId: number): Promise<InviteLink[]>;
    create(clubId: number, body: CreateInviteLink): Promise<InviteLink>;
    revoke(clubId: number, linkId: number): Promise<void>;
    /** 404 for unknown codes; expired/revoked links resolve with that status. */
    resolve(code: string): Promise<InviteLanding>;
    /** Uses a link: joins (open/secret) or sends a request (closed). */
    use(code: string, answer?: string): Promise<ClubRelation>;
  };
  /** Personal invitations sent to one user (email link /club_invite?token=…). */
  invitations: {
    byToken(token: string): Promise<GetInvitation>;
    accept(invitationId: number): Promise<void>;
    decline(invitationId: number): Promise<void>;
  };
  genres: {
    list(): Promise<GetGenre[]>;
  };
  sessions: SessionsApi;
  threads: ThreadsApi;
  activities: ActivitiesApi;
  /** Club management (owner/moderators), leaving and reporting. Phases 3–5. */
  clubAdmin: ClubAdminApi;
  works: {
    list(): Promise<GetWork[]>;
    search(q: string): Promise<GetWork[]>;
    get(workId: number): Promise<GetWork>;
    editions(workId: number): Promise<GetEdition[]>;
  };
  notifications: {
    /** Newest first. [pending backend: actor and gating fields of NotificationView] */
    list(): Promise<NotificationView[]>;
    unreadCount(): Promise<number>;
    markRead(id: number): Promise<void>;
    markAllRead(): Promise<void>;
    /** Built from /notifications/preferences. [pending backend: quiet hours, digest day/time, 3 rows] */
    settings(): Promise<NotificationSettings>;
    saveSettings(settings: NotificationSettings): Promise<NotificationSettings>;
  };
  feed: {
    /** Followed users' reviews and club joins. */
    home(page?: PageRequest): Promise<PageResult<FeedItemView>>;
    /** Summaries from the user's clubs. [pending backend] */
    clubActivity(): Promise<ClubActivityItem[]>;
    /** Home hero and "Mening klublarim". [pending backend: progress, unread counts] */
    summary(): Promise<HomeSummary>;
    /** RSVP from a feed event card. */
    rsvp(clubId: number, eventId: number, status: "yes" | "no" | "maybe"): Promise<void>;
  };
  /** Profiles of people and follows (K-Profile). */
  social: {
    /** "/profil/[handle]": username or numeric id → user id. 404 if unknown. [pending backend: username lookup] */
    resolveUser(handle: string): Promise<number>;
    /** 403 when the profile is private / followers-only, like GET /profile/{id}. */
    stats(userId: number): Promise<ProfileStats>;
    /** [pending backend: other users' clubs, reading, finished books, activity] */
    overview(userId: number): Promise<ProfileOverview>;
    followState(userId: number): Promise<FollowState>;
    /** Public profile: follows at once ("following"). Otherwise sends a request the person approves ("requested"). [pending backend: approval] */
    follow(userId: number): Promise<FollowState>;
    /** Withdraws a request that is still waiting. [pending backend] */
    cancelRequest(userId: number): Promise<void>;
    unfollow(userId: number): Promise<void>;
    /** Requests to follow the signed-in user, newest first. [pending backend] */
    requests(): Promise<FollowRequest[]>;
    approveRequest(requestId: number): Promise<void>;
    declineRequest(requestId: number): Promise<void>;
    /** [pending backend: lists of other users] */
    followers(userId: number): Promise<FollowUser[]>;
    following(userId: number): Promise<FollowUser[]>;
  };
  /** Phase 6: catalog, shelves, progress, reviews, goals (see library-contract.ts). */
  library: LibraryApi;
  /** Phase 8: account settings (see contract-account.ts). */
  account: AccountApi;
  /** Phase 9: staff tools (see contract-staff.ts). */
  staff: StaffApi;
  /** Phase 9: published announcements and evaluated feature flags for everyone. */
  platform: PlatformApi;
}
