import type {
  AuthUser,
  ClubCard,
  ClubDiscoveryParams,
  ClubDiscoveryResult,
  ClubJoinSettings,
  ClubRelation,
  CreateClub,
  CreateInviteLink,
  CreateMilestone,
  CreateReadingSession,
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
  FeedItem,
  GetClubEvent,
  GetClubPreview,
  GetClub,
  GetMembership,
  GetMilestone,
  GetNotification,
  GetPollResult,
  GetProfile,
  GetReadingSession,
  GetThread,
  GetVotingPoll,
  GetWork,
  LoginCredentials,
  LoginResult,
  PageRequest,
  PageResult,
  PostOrPartial,
  Token,
  TwoFactorVerify,
  UserRegister,
} from "./types";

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
    resetPassword(body: ResetPassword): Promise<void>;
  };
  legal: {
    /** Current versions of the legal documents (auth required by the backend). */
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
  sessions: {
    active(clubId: number): Promise<GetReadingSession | null>;
    milestones(clubId: number, sessionId: number): Promise<GetMilestone[]>;
    create(clubId: number, body: CreateReadingSession): Promise<GetReadingSession>;
    createMilestone(clubId: number, sessionId: number, body: CreateMilestone): Promise<GetMilestone>;
  };
  threads: {
    general(clubId: number): Promise<GetThread[]>;
    forMilestone(clubId: number, sessionId: number, milestoneId: number): Promise<GetThread[]>;
    /** Posts of a thread. Gated posts come back without `body`. */
    posts(thread: GetThread, clubId: number): Promise<PostOrPartial[]>;
  };
  activities: {
    futureEvents(clubId: number): Promise<GetClubEvent[]>;
    activePoll(clubId: number): Promise<GetVotingPoll | null>;
    pollResults(clubId: number, pollId: number): Promise<GetPollResult[]>;
  };
  works: {
    list(): Promise<GetWork[]>;
    search(q: string): Promise<GetWork[]>;
    get(workId: number): Promise<GetWork>;
    editions(workId: number): Promise<GetEdition[]>;
  };
  notifications: {
    list(): Promise<GetNotification[]>;
    unreadCount(): Promise<number>;
    markRead(id: number): Promise<void>;
    markAllRead(): Promise<void>;
  };
  feed: {
    home(page?: PageRequest): Promise<PageResult<FeedItem>>;
  };
}
