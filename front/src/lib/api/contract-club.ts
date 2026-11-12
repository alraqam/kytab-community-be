import type {
  ClubJoinRequest,
  ClubModerationSummary,
  ClubNotifyLevel,
  ClubSettings,
  CreateClubComplaint,
  CreateClubEvent,
  CreateMilestone,
  CreatePoll,
  CreatePost,
  CreateReadingSession,
  CreateThreadTarget,
  EventReminder,
  GetBlockedMember,
  GetClubComplaint,
  GetClubEvent,
  GetDiscussionPrompt,
  GetEventRSVP,
  GetMilestone,
  GetMilestoneProgress,
  GetPollCandidate,
  GetPollResult,
  GetPollVote,
  GetPost,
  GetPostReaction,
  GetReadingSession,
  GetThread,
  GetVotingPoll,
  PersonName,
  PollDetails,
  PollNomination,
  PostOrPartial,
  RSVPResults,
  RSVPStatus,
  UpdateClubSettings,
  UpdateMilestone,
  UpdatePost,
} from "./types";

/**
 * Club room endpoints (phases 3–5). Kept apart from contract.ts so the club
 * room grows without touching the shared contract.
 */

/** Where the reader is: a milestone of the session, or the whole book. */
export type ProgressTarget = { milestoneId: number } | "finished";

export interface SessionsApi {
  active(clubId: number): Promise<GetReadingSession | null>;
  /** All sessions of the club, newest first (history uses the completed ones). */
  list(clubId: number): Promise<GetReadingSession[]>;
  milestones(clubId: number, sessionId: number): Promise<GetMilestone[]>;
  create(clubId: number, body: CreateReadingSession): Promise<GetReadingSession>;
  /** Marks the session completed. */
  complete(clubId: number, sessionId: number): Promise<void>;
  createMilestone(clubId: number, sessionId: number, body: CreateMilestone): Promise<GetMilestone>;
  updateMilestone(clubId: number, sessionId: number, milestoneId: number, body: UpdateMilestone): Promise<void>;
  deleteMilestone(clubId: number, sessionId: number, milestoneId: number): Promise<void>;
  /** The current user's marker, or null before they set one. */
  myProgress(clubId: number, sessionId: number): Promise<GetMilestoneProgress | null>;
  /** Every member's marker (journey avatars). */
  membersProgress(clubId: number, sessionId: number): Promise<GetMilestoneProgress[]>;
  /** Moves the current user's marker (creates it the first time). */
  setProgress(clubId: number, sessionId: number, target: ProgressTarget): Promise<GetMilestoneProgress>;
  prompts(clubId: number, sessionId: number, milestoneId: number): Promise<GetDiscussionPrompt[]>;
  createPrompt(clubId: number, sessionId: number, milestoneId: number, text: string): Promise<GetDiscussionPrompt>;
  updatePrompt(clubId: number, sessionId: number, milestoneId: number, promptId: number, text: string): Promise<void>;
  deletePrompt(clubId: number, sessionId: number, milestoneId: number, promptId: number): Promise<void>;
  /** Page the user reached in their personal reading of a work, for "Sinxronlash". [pending backend] */
  personalPage(workId: number): Promise<number | null>;
}

export interface ThreadsApi {
  general(clubId: number): Promise<GetThread[]>;
  /** Threads of one milestone. Unreached milestones: the backend answers 403; mocks list titles. */
  forMilestone(clubId: number, sessionId: number, milestoneId: number): Promise<GetThread[]>;
  /** One thread by id (general or any milestone of the given session). */
  get(clubId: number, threadId: number, sessionId?: number | null): Promise<GetThread>;
  create(clubId: number, target: CreateThreadTarget): Promise<GetThread>;
  rename(thread: GetThread, clubId: number, title: string): Promise<void>;
  setLocked(thread: GetThread, clubId: number, locked: boolean): Promise<void>;
  setPinned(thread: GetThread, clubId: number, pinned: boolean): Promise<void>;
  remove(thread: GetThread, clubId: number): Promise<void>;
  /** Posts of a thread. Gated posts come back without `body`. */
  posts(thread: GetThread, clubId: number): Promise<PostOrPartial[]>;
  /** Body of one gated post; does not move the progress marker. */
  revealPost(thread: GetThread, clubId: number, postId: number): Promise<GetPost>;
  createPost(thread: GetThread, clubId: number, body: CreatePost): Promise<GetPost>;
  updatePost(thread: GetThread, clubId: number, postId: number, body: UpdatePost): Promise<void>;
  deletePost(thread: GetThread, clubId: number, postId: number): Promise<void>;
  reactions(thread: GetThread, clubId: number, postId: number): Promise<GetPostReaction[]>;
  react(thread: GetThread, clubId: number, postId: number, emoji: string): Promise<GetPostReaction>;
  unreact(thread: GetThread, clubId: number, postId: number, reactionId: number): Promise<void>;
}

export interface ActivitiesApi {
  futureEvents(clubId: number): Promise<GetClubEvent[]>;
  allEvents(clubId: number): Promise<GetClubEvent[]>;
  event(clubId: number, eventId: number): Promise<GetClubEvent>;
  createEvent(clubId: number, body: CreateClubEvent): Promise<GetClubEvent>;
  updateEvent(clubId: number, eventId: number, body: Partial<CreateClubEvent>): Promise<void>;
  deleteEvent(clubId: number, eventId: number): Promise<void>;
  rsvps(clubId: number, eventId: number): Promise<GetEventRSVP[]>;
  rsvpResults(clubId: number, eventId: number): Promise<RSVPResults>;
  rsvp(clubId: number, eventId: number, status: RSVPStatus): Promise<GetEventRSVP>;
  /** [pending backend] */
  reminder(clubId: number, eventId: number): Promise<EventReminder>;
  /** [pending backend] */
  setReminder(clubId: number, eventId: number, minutesBefore: number | null): Promise<EventReminder>;

  activePoll(clubId: number): Promise<GetVotingPoll | null>;
  polls(clubId: number): Promise<GetVotingPoll[]>;
  /** [pending backend] title and description of a poll. */
  pollDetails(clubId: number, pollId: number): Promise<PollDetails>;
  createPoll(clubId: number, body: CreatePoll): Promise<GetVotingPoll>;
  closePoll(clubId: number, pollId: number): Promise<void>;
  deletePoll(clubId: number, pollId: number): Promise<void>;
  candidates(clubId: number, pollId: number): Promise<GetPollCandidate[]>;
  addCandidate(clubId: number, pollId: number, workId: number): Promise<GetPollCandidate>;
  votes(clubId: number, pollId: number): Promise<GetPollVote[]>;
  vote(clubId: number, pollId: number, candidateId: number): Promise<GetPollVote>;
  pollResults(clubId: number, pollId: number): Promise<GetPollResult[]>;
  /** [pending backend] members propose books; a moderator approves them. */
  nominations(clubId: number, pollId: number): Promise<PollNomination[]>;
  nominate(clubId: number, pollId: number, workId: number): Promise<PollNomination>;
  reviewNomination(clubId: number, pollId: number, nominationId: number, approve: boolean): Promise<PollNomination>;
}

/** Owner and moderator tools, plus leaving and reporting. */
export interface ClubAdminApi {
  leave(clubId: number): Promise<void>;
  kick(clubId: number, userId: number): Promise<void>;
  setModerator(clubId: number, userId: number, moderator: boolean): Promise<void>;
  transfer(clubId: number, userId: number): Promise<void>;
  /** "Klubni o'chirish": the backend archives the club. */
  archive(clubId: number): Promise<void>;
  joinRequests(clubId: number): Promise<ClubJoinRequest[]>;
  reviewJoinRequest(requestId: number, accept: boolean): Promise<void>;
  blocked(clubId: number): Promise<GetBlockedMember[]>;
  block(clubId: number, userId: number): Promise<GetBlockedMember>;
  unblock(clubId: number, blockId: number): Promise<void>;
  /** [pending backend] */
  settings(clubId: number): Promise<ClubSettings>;
  /** [pending backend] */
  updateSettings(clubId: number, body: UpdateClubSettings): Promise<ClubSettings>;
  /** [pending backend] */
  notifyLevel(clubId: number): Promise<ClubNotifyLevel>;
  /** [pending backend] */
  setNotifyLevel(clubId: number, level: ClubNotifyLevel): Promise<void>;
  complaints(clubId: number): Promise<GetClubComplaint[]>;
  escalate(clubId: number, complaintId: number): Promise<void>;
  report(body: CreateClubComplaint): Promise<GetClubComplaint>;
  moderationSummary(clubId: number): Promise<ClubModerationSummary>;
  /** Names for a list of users (profiles), cached by the caller. */
  people(userIds: number[]): Promise<PersonName[]>;
}
