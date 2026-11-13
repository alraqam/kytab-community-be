/**
 * HTTP adapter for the club room (phases 3–5). Endpoints the backend lacks
 * are delegated to the mock adapter and marked [pending backend].
 */
import { mockActivities, mockClubAdmin } from "@/lib/mocks/club-room";
import { realLibraryApi } from "./library-real";
import type { ActivitiesApi, ClubAdminApi, SessionsApi, ThreadsApi } from "./contract-club";
import { ApiError, request } from "./http";
import type {
  ClubJoinRequest,
  ClubModerationSummary,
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
  GetProfile,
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
  // [pending backend] no "my current page for a work" endpoint; the sync offer stays hidden.
  personalPage: (workId) => realLibraryApi.progress.current(workId).then((p) => (p?.pages_read ? p.pages_read : null), () => null),
};

/* ---------- threads ---------- */

export const realThreads: ThreadsApi = {
  general: (clubId) => request<GetThread[]>(`/clubs/${clubId}/thread/`),
  async forMilestone(clubId, sessionId, milestoneId) {
    try {
      return await request<GetThread[]>(`${milestoneBase(clubId, sessionId, milestoneId)}/thread/`);
    } catch (e) {
      // [pending backend] unreached milestones answer 403 instead of listing titles.
      if (e instanceof ApiError && e.status === 403) return [];
      throw e;
    }
  },
  async get(clubId, threadId, sessionId) {
    const general = await request<GetThread[]>(`/clubs/${clubId}/thread/`);
    const found = general.find((t) => t.id === threadId);
    if (found) return found;
    // No "thread by id" route without its milestone: try each milestone's reveal route,
    // the given (active) session first, then past sessions (archive links).
    const all = await realSessions.list(clubId);
    const order = [...new Set([sessionId, ...all.map((s) => s.id)].filter((x): x is number => x != null))];
    for (const session of order) {
      for (const m of await realSessions.milestones(clubId, session)) {
        const t = await orNull(request<GetThread>(`${milestoneBase(clubId, session, m.id)}/thread/${threadId}/reveal`));
        if (t) return t;
      }
    }
    throw new ApiError(404, "Thread not found");
  },
  create(clubId, { title, milestone }) {
    const path = milestone
      ? `${milestoneBase(clubId, milestone.sessionId, milestone.milestoneId)}/thread/`
      : `/clubs/${clubId}/thread/`;
    return request<GetThread>(path, { method: "POST", body: { title } });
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
  // [pending backend] personal event reminders.
  reminder: (clubId, eventId) => mockActivities.reminder(clubId, eventId),
  setReminder: (clubId, eventId, minutes) => mockActivities.setReminder(clubId, eventId, minutes),

  activePoll: (clubId) => orNull(request<GetVotingPoll>(`${polls(clubId)}/active`)),
  polls: (clubId) => request<GetVotingPoll[]>(`${polls(clubId)}/`),
  // [pending backend] polls have no title or description yet.
  pollDetails: async (_clubId, pollId) => ({ poll_id: pollId, title: "Keyingi kitob", description: null }),
  async createPoll(clubId, { closes_at, work_ids }) {
    // [pending backend] title and description are not stored yet.
    const poll = await request<GetVotingPoll>(`${polls(clubId)}/`, { method: "POST", body: { closes_at } });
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
  // [pending backend] nominations with moderator approval. Until then the
  // real candidates are shown as approved and members cannot nominate.
  async nominations(clubId, pollId) {
    const list = await request<GetPollCandidate[]>(`${polls(clubId)}/${pollId}/candidate/`);
    return list.map((c) => ({
      id: c.id,
      poll_id: c.poll_id,
      work_id: c.work_id,
      work_title: c.work_title,
      nominated_by_id: 0,
      nominated_by_username: null,
      status: "approved" as const,
      candidate_id: c.id,
      created_at: "",
    }));
  },
  async nominate(clubId, pollId, workId) {
    // Managers can add candidates directly; members wait for the backend.
    const c = await request<GetPollCandidate>(`${polls(clubId)}/${pollId}/candidate/`, { method: "POST", body: { work_id: workId } });
    return { id: c.id, poll_id: pollId, work_id: workId, work_title: c.work_title, nominated_by_id: 0, nominated_by_username: null, status: "approved", candidate_id: c.id, created_at: "" };
  },
  reviewNomination: () => Promise.reject(new ApiError(501, "Nomination review is not available yet")),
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
    // [pending backend] the join-question answer is not stored yet.
    return list.map<ClubJoinRequest>((r) => ({ ...r, answer: null }));
  },
  reviewJoinRequest: (requestId, accept) => request(`/join-request/${requestId}/${accept ? "accept" : "reject"}`, { method: "PUT" }),
  blocked: (clubId) => request<GetBlockedMember[]>(`/clubs/${clubId}/block/`),
  block: (clubId, userId) => request<GetBlockedMember>(`/clubs/${clubId}/block/`, { method: "POST", body: { user_id: userId } }),
  // The backend reads the block id from a query parameter named `join_request_id`.
  unblock: (clubId, blockId) => request(`/clubs/${clubId}/block/`, { method: "DELETE", query: { join_request_id: blockId } }),
  // [pending backend] club settings toggles and the per-member notification level.
  settings: (clubId) => mockClubAdmin.settings(clubId),
  updateSettings: (clubId, body) => mockClubAdmin.updateSettings(clubId, body),
  notifyLevel: (clubId) => mockClubAdmin.notifyLevel(clubId),
  setNotifyLevel: (clubId, level) => mockClubAdmin.setNotifyLevel(clubId, level),
  complaints: (clubId) => request<GetClubComplaint[]>(`/clubs/${clubId}/complaint/`),
  escalate: (clubId, complaintId) => request(`/clubs/${clubId}/complaint/${complaintId}/escalate`, { method: "PUT" }),
  report: (body) => request<GetClubComplaint>("/complaint/", { method: "POST", body }),
  moderationSummary: (clubId) => request<ClubModerationSummary>(`/clubs/${clubId}/analytics/moderation`),
  async people(userIds) {
    const missing = [...new Set(userIds)].filter((id) => !profileCache.has(id));
    await Promise.all(
      missing.map(async (id) => {
        try {
          const p = await request<GetProfile>(`/profile/${id}`);
          profileCache.set(id, { user_id: id, username: p.username ?? null, fullname: p.fullname ?? null, avatar: p.avatar ?? null });
        } catch {
          profileCache.set(id, { user_id: id, username: null, fullname: null, avatar: null });
        }
      }),
    );
    return [...new Set(userIds)].map((id) => profileCache.get(id)!);
  },
};
