/** HTTP adapter for the club room (phases 3–5). */
import { realLibraryApi } from "./library-real";
import type { ActivitiesApi, ClubAdminApi, SessionsApi, ThreadsApi } from "./contract-club";
import { ApiError, request } from "./http";
import type {
  ClubJoinRequest,
  ClubModerationSummary,
  ClubNotifyLevel,
  ClubSettings,
  EventReminder,
  GetClubPreview,
  GetNotificationPreference,
  NotificationCategory,
  PollNomination,
  GetBlockedMember,
  GetClubComplaint,
  GetClubEvent,
  GetDiscussionPrompt,
  GetEventRSVP,
  GetJoinRequest,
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
  PostOrPartial,
  RSVPResults,
} from "./types";

async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

const sessionBase = (clubId: number, sessionId: number) => `/clubs/${clubId}/sessions/${sessionId}`;
const milestoneBase = (clubId: number, sessionId: number, milestoneId: number) => `${sessionBase(clubId, sessionId)}/milestone/${milestoneId}`;

/** Base path of a thread: general threads live under the club, the rest under their milestone. */
function threadBase(thread: GetThread, clubId: number): string {
  if (thread.is_general || thread.milestone_id == null || thread.session_id == null) return `/clubs/${clubId}/thread/${thread.id}`;
  return `${milestoneBase(clubId, thread.session_id, thread.milestone_id)}/thread/${thread.id}`;
}

/* ---------- sessions ---------- */

export const realSessions: SessionsApi = {
  async active(clubId) {
    const list = await orNull(request<GetReadingSession[]>(`/clubs/${clubId}/sessions/active`));
    return list?.[0] ?? null;
  },
  async list(clubId) {
    const list = await request<GetReadingSession[]>(`/clubs/${clubId}/sessions/`);
    return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async milestones(clubId, sessionId) {
    const list = await request<GetMilestone[]>(`${sessionBase(clubId, sessionId)}/milestone/`);
    return [...list].sort((a, b) => a.order_index - b.order_index);
  },
  create: (clubId, body) => request<GetReadingSession>(`/clubs/${clubId}/sessions/`, { method: "POST", body }),
  complete: (clubId, sessionId) => request(sessionBase(clubId, sessionId), { method: "PUT" }),
  createMilestone: (clubId, sessionId, body) =>
    request<GetMilestone>(`${sessionBase(clubId, sessionId)}/milestone/`, { method: "POST", body }),
  updateMilestone: (clubId, sessionId, milestoneId, body) =>
    request(`${sessionBase(clubId, sessionId)}/milestone/${milestoneId}`, { method: "PUT", body }),
  deleteMilestone: (clubId, sessionId, milestoneId) =>
    request(`${sessionBase(clubId, sessionId)}/milestone/${milestoneId}`, { method: "DELETE" }),
  myProgress: (clubId, sessionId) => orNull(request<GetMilestoneProgress>(sessionBase(clubId, sessionId))),
  membersProgress: (clubId, sessionId) => request<GetMilestoneProgress[]>(`${sessionBase(clubId, sessionId)}/progress`),
  async setProgress(clubId, sessionId, target) {
    const stones = await realSessions.milestones(clubId, sessionId);
    const milestone = target === "finished" ? stones[stones.length - 1] : stones.find((m) => m.id === target.milestoneId);
    if (!milestone) throw new ApiError(404, "Milestone not found");
    const base = `${milestoneBase(clubId, sessionId, milestone.id)}/progress`;
    const current = await realSessions.myProgress(clubId, sessionId);
    let row: GetMilestoneProgress;
    if (!current) {
      row = await request<GetMilestoneProgress>(`${base}/`, { method: "POST" });
    } else {
      await request(`${base}/${current.id}`, { method: "PUT" });
      row = { ...current, milestone_id: milestone.id, milestone_label: milestone.label };
    }
    if (target === "finished") {
      await request(`${base}/${row.id}/finish`, { method: "PUT" });
      row = { ...row, is_finished: true };
    }
    return (await realSessions.myProgress(clubId, sessionId)) ?? row;
  },
  prompts: (clubId, sessionId, milestoneId) =>
    request<GetDiscussionPrompt[]>(`${milestoneBase(clubId, sessionId, milestoneId)}/prompt/`),
  createPrompt: (clubId, sessionId, milestoneId, text) =>
    request<GetDiscussionPrompt>(`${milestoneBase(clubId, sessionId, milestoneId)}/prompt/`, { method: "POST", body: { text } }),
  updatePrompt: (clubId, sessionId, milestoneId, promptId, text) =>
    request(`${milestoneBase(clubId, sessionId, milestoneId)}/prompt/${promptId}`, { method: "PUT", body: { text } }),
  deletePrompt: (clubId, sessionId, milestoneId, promptId) =>
    request(`${milestoneBase(clubId, sessionId, milestoneId)}/prompt/${promptId}`, { method: "DELETE" }),
  // From the personal reading progress in the library.
  personalPage: (workId) => realLibraryApi.progress.current(workId).then((p) => (p?.pages_read ? p.pages_read : null), () => null),
};

/* ---------- threads ---------- */

export const realThreads: ThreadsApi = {
  general: (clubId) => request<GetThread[]>(`/clubs/${clubId}/thread/`),
  forMilestone: (clubId, sessionId, milestoneId) => request<GetThread[]>(`${milestoneBase(clubId, sessionId, milestoneId)}/thread/`),
  get: (clubId, threadId) => request<GetThread>(`/clubs/${clubId}/thread/${threadId}`),
  create(clubId, { title, milestone, final }) {
    const path = milestone
      ? `${milestoneBase(clubId, milestone.sessionId, milestone.milestoneId)}/thread/`
      : `/clubs/${clubId}/thread/`;
    return request<GetThread>(path, { method: "POST", body: { title, is_final: !!milestone && !!final } });
  },
  rename: (thread, clubId, title) => request(threadBase(thread, clubId), { method: "PUT", body: { title } }),
  setLocked: (thread, clubId, locked) => request(`${threadBase(thread, clubId)}/${locked ? "lock" : "unlock"}`, { method: "PUT" }),
  setPinned: (thread, clubId, pinned) => request(`${threadBase(thread, clubId)}/${pinned ? "pin" : "unpin"}`, { method: "PUT" }),
  remove: (thread, clubId) => request(threadBase(thread, clubId), { method: "DELETE" }),
  posts: (thread, clubId) => request<PostOrPartial[]>(`${threadBase(thread, clubId)}/post/`),
  async revealPost(thread, clubId, postId) {
    if (thread.is_general) {
      // General threads are never gated; the list already has the body.
      const all = await request<GetPost[]>(`${threadBase(thread, clubId)}/post/`);
      const p = all.find((x) => x.id === postId);
      if (!p) throw new ApiError(404, "Post not found");
      return p;
    }
    return request<GetPost>(`${threadBase(thread, clubId)}/post/${postId}/reveal`);
  },
  createPost: (thread, clubId, body) => request<GetPost>(`${threadBase(thread, clubId)}/post/`, { method: "POST", body }),
  updatePost: (thread, clubId, postId, body) => request(`${threadBase(thread, clubId)}/post/${postId}`, { method: "PUT", body }),
  deletePost: (thread, clubId, postId) => request(`${threadBase(thread, clubId)}/post/${postId}`, { method: "DELETE" }),
  reactions: (thread, clubId, postId) => request<GetPostReaction[]>(`${threadBase(thread, clubId)}/post/${postId}/reaction/`),
  react: (thread, clubId, postId, emoji) =>
    request<GetPostReaction>(`${threadBase(thread, clubId)}/post/${postId}/reaction/`, { method: "POST", body: { emoji } }),
  unreact: (thread, clubId, postId, reactionId) =>
    request(`${threadBase(thread, clubId)}/post/${postId}/reaction/${reactionId}`, { method: "DELETE" }),
};

/* ---------- activities ---------- */

const events = (clubId: number) => `/clubs/${clubId}/events`;
const polls = (clubId: number) => `/clubs/${clubId}/poll`;

export const realActivities: ActivitiesApi = {
  futureEvents: (clubId) => request<GetClubEvent[]>(`${events(clubId)}/future`),
  allEvents: (clubId) => request<GetClubEvent[]>(`${events(clubId)}/all`),
  event: (clubId, eventId) => request<GetClubEvent>(`${events(clubId)}/${eventId}`),
  createEvent: (clubId, body) => request<GetClubEvent>(`${events(clubId)}/`, { method: "POST", body }),
  updateEvent: (clubId, eventId, body) => request(`${events(clubId)}/${eventId}`, { method: "PUT", body }),
  deleteEvent: (clubId, eventId) => request(`${events(clubId)}/${eventId}`, { method: "DELETE" }),
  rsvps: (clubId, eventId) => request<GetEventRSVP[]>(`${events(clubId)}/${eventId}/rsvp/`),
  rsvpResults: (clubId, eventId) => request<RSVPResults>(`${events(clubId)}/${eventId}/rsvp/results`),
  rsvp: (clubId, eventId, status) => request<GetEventRSVP>(`${events(clubId)}/${eventId}/rsvp/`, { method: "POST", body: { status } }),
  reminder: (clubId, eventId) => request<EventReminder>(`${events(clubId)}/${eventId}/reminder/`),
  setReminder: (clubId, eventId, minutes) =>
    request<EventReminder>(`${events(clubId)}/${eventId}/reminder/`, { method: "PUT", body: { minutes_before: minutes } }),

  activePoll: (clubId) => orNull(request<GetVotingPoll>(`${polls(clubId)}/active`)),
  polls: (clubId) => request<GetVotingPoll[]>(`${polls(clubId)}/`),
  async pollDetails(clubId, pollId) {
    const poll = (await request<GetVotingPoll[]>(`${polls(clubId)}/`)).find((p) => p.id === pollId);
    return { poll_id: pollId, title: poll?.title ?? "Keyingi kitob", description: poll?.description ?? null };
  },
  async createPoll(clubId, { closes_at, title, description, work_ids }) {
    const poll = await request<GetVotingPoll>(`${polls(clubId)}/`, { method: "POST", body: { closes_at, title, description } });
    for (const workId of work_ids) {
      await request(`${polls(clubId)}/${poll.id}/candidate/`, { method: "POST", body: { work_id: workId } });
    }
    return poll;
  },
  closePoll: (clubId, pollId) => request(`${polls(clubId)}/${pollId}/close`, { method: "PUT" }),
  deletePoll: (clubId, pollId) => request(`${polls(clubId)}/${pollId}`, { method: "DELETE" }),
  candidates: (clubId, pollId) => request<GetPollCandidate[]>(`${polls(clubId)}/${pollId}/candidate/`),
  addCandidate: (clubId, pollId, workId) =>
    request<GetPollCandidate>(`${polls(clubId)}/${pollId}/candidate/`, { method: "POST", body: { work_id: workId } }),
  votes: (clubId, pollId) => request<GetPollVote[]>(`${polls(clubId)}/${pollId}/vote/`),
  vote: (clubId, pollId, candidateId) =>
    request<GetPollVote>(`${polls(clubId)}/${pollId}/vote/`, { method: "POST", body: { candidate_id: candidateId } }),
  pollResults: (clubId, pollId) => request<GetPollResult[]>(`${polls(clubId)}/${pollId}/results`),
  nominations: (clubId, pollId) => request<PollNomination[]>(`${polls(clubId)}/${pollId}/nomination/`),
  nominate: (clubId, pollId, workId) =>
    request<PollNomination>(`${polls(clubId)}/${pollId}/nomination/`, { method: "POST", body: { work_id: workId } }),
  reviewNomination: (clubId, pollId, nominationId, approve) =>
    request<PollNomination>(`${polls(clubId)}/${pollId}/nomination/${nominationId}/${approve ? "approve" : "reject"}`, { method: "PUT" }),
};

/* ---------- club admin ---------- */

const profileCache = new Map<number, PersonName>();

export const realClubAdmin: ClubAdminApi = {
  leave: (clubId) => request(`/clubs/${clubId}/membership/`, { method: "DELETE" }),
  kick: (clubId, userId) => request(`/clubs/${clubId}/membership/kick`, { method: "DELETE", body: { member_id: userId } }),
  setModerator: (clubId, userId, moderator) =>
    request(`/clubs/${clubId}/membership/${moderator ? "assign-moderator" : "remove-moderator"}`, { method: "PUT", body: { user_id: userId } }),
  transfer: (clubId, userId) => request(`/clubs/${clubId}/transfer`, { method: "PUT", body: { user_id: userId } }),
  archive: (clubId) => request(`/clubs/${clubId}`, { method: "DELETE" }),
  async joinRequests(clubId) {
    const list = await request<GetJoinRequest[]>("/join-request/", { query: { club_id: clubId } });
    return list.map<ClubJoinRequest>((r) => ({ ...r, answer: r.answer ?? null }));
  },
  reviewJoinRequest: (requestId, accept) => request(`/join-request/${requestId}/${accept ? "accept" : "reject"}`, { method: "PUT" }),
  blocked: (clubId) => request<GetBlockedMember[]>(`/clubs/${clubId}/block/`),
  block: (clubId, userId) => request<GetBlockedMember>(`/clubs/${clubId}/block/`, { method: "POST", body: { user_id: userId } }),
  unblock: (clubId, blockId) => request(`/clubs/${clubId}/block/`, { method: "DELETE", query: { block_id: blockId } }),
  async settings(clubId) {
    const preview = await request<GetClubPreview>(`/clubs/${clubId}/preview`);
    return toSettings(clubId, preview.join_question ?? null, preview.members_can_invite ?? true);
  },
  async updateSettings(clubId, body) {
    // The backend has no "ask" flag: a stored question means it is asked; "" removes it.
    const join_question = body.ask_join_question === false ? "" : body.join_question?.trim() ? body.join_question.trim() : undefined;
    if (join_question !== undefined || body.members_can_invite !== undefined) {
      await request(`/clubs/${clubId}`, { method: "PUT", body: { join_question, members_can_invite: body.members_can_invite } });
    }
    const next = await realClubAdmin.settings(clubId);
    // Toggled on but no question saved yet: keep the toggle on so the owner can type one.
    return body.ask_join_question && !next.join_question ? { ...next, ask_join_question: true } : next;
  },
  async notifyLevel(clubId) {
    const own = (await request<GetNotificationPreference[]>("/notifications/preferences/")).filter((p) => p.club_id === clubId);
    if (own.some((p) => p.digest_frequency === "weekly")) return "weekly";
    if (own.some((p) => !p.in_app_enabled)) return "important";
    return "all";
  },
  async setNotifyLevel(clubId, level) {
    const prefs = await request<GetNotificationPreference[]>("/notifications/preferences/");
    await Promise.all(
      CLUB_NOTIFY_CATEGORIES.map((category) => {
        const body = clubLevelPreference(level, category, prefs.find((p) => p.club_id === null && p.category === category));
        const existing = prefs.find((p) => p.club_id === clubId && p.category === category);
        return existing
          ? request(`/notifications/preferences/${existing.id}`, { method: "PUT", body })
          : request("/notifications/preferences/", { method: "POST", body: { ...body, category, club_id: clubId } });
      }),
    );
  },
  complaints: (clubId) => request<GetClubComplaint[]>(`/clubs/${clubId}/complaint/`),
  escalate: (clubId, complaintId) => request(`/clubs/${clubId}/complaint/${complaintId}/escalate`, { method: "PUT" }),
  report: (body) => request<GetClubComplaint>("/complaint/", { method: "POST", body }),
  moderationSummary: (clubId) => request<ClubModerationSummary>(`/clubs/${clubId}/analytics/moderation`),
  async people(userIds) {
    const missing = [...new Set(userIds)].filter((id) => !profileCache.has(id));
    // Names and avatars are public whatever the profile visibility; up to 100 ids per call.
    for (let i = 0; i < missing.length; i += 100) {
      const chunk = missing.slice(i, i + 100);
      const query = new URLSearchParams(chunk.map((id) => ["ids", String(id)]));
      try {
        for (const p of await request<PersonName[]>(`/profile/names?${query}`)) profileCache.set(p.user_id, p);
      } catch {
        /* names stay as usernames */
      }
      for (const id of chunk) if (!profileCache.has(id)) profileCache.set(id, { user_id: id, username: null, fullname: null, avatar: null });
    }
    return [...new Set(userIds)].map((id) => profileCache.get(id)!);
  },
};

function toSettings(clubId: number, joinQuestion: string | null, membersCanInvite: boolean): ClubSettings {
  return { club_id: clubId, ask_join_question: !!joinQuestion, join_question: joinQuestion, members_can_invite: membersCanInvite };
}

/* ---------- per-club notification level ---------- */

/** Categories a club sends; the level is stored as one club-scoped preference per category. */
const CLUB_NOTIFY_CATEGORIES: NotificationCategory[] = [
  "mention",
  "event_reminder",
  "poll_opening",
  "poll_closing",
  "milestone_date_reached",
  "discussion_prompt",
  "general",
];
/** "Faqat muhimlari": meetings and polls. */
const IMPORTANT_CATEGORIES: NotificationCategory[] = ["event_reminder", "poll_opening", "poll_closing"];

function clubLevelPreference(level: ClubNotifyLevel, category: NotificationCategory, global?: GetNotificationPreference) {
  // Channels follow the user's general settings; the level only narrows them for this club.
  const base = { in_app_enabled: global?.in_app_enabled ?? true, email_enabled: global?.email_enabled ?? false, push_enabled: global?.push_enabled ?? false };
  if (level === "weekly") return { in_app_enabled: base.in_app_enabled, email_enabled: true, push_enabled: false, digest_frequency: "weekly" as const };
  if (level === "important" && !IMPORTANT_CATEGORIES.includes(category)) {
    return { in_app_enabled: false, email_enabled: false, push_enabled: false, digest_frequency: "none" as const };
  }
  return { ...base, digest_frequency: "none" as const };
}
