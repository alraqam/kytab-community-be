/**
 * Mock adapter for the club room (phases 3–5). Plugged into mockApi as
 * `sessions`, `threads`, `activities` and `clubAdmin`. Permission checks
 * follow the backend (members post, owner/moderators manage).
 */
import type { ActivitiesApi, ClubAdminApi, SessionsApi, ThreadsApi } from "@/lib/api/contract-club";
import { mockLibraryApi } from "./library";
import { ApiError } from "@/lib/api/http";
import type {
  ClubSettings,
  GetClubEvent,
  GetMilestone,
  GetMilestoneProgress,
  GetPost,
  GetReadingSession,
  GetThread,
  PostOrPartial,
} from "@/lib/api/types";
import { POST_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/api/types";
import { mockAccounts } from "./accounts";
import { mockDb, mutate, nextId } from "./db";
import { extraPeople, roomDb, roomMutate, roomNextId } from "./club-room-store";
import { seedWorks } from "./seed";
import { staffHasClubAccess } from "./staff";

const LATENCY_MS = 180;

function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS));
}

function fail(status: number, detail: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new ApiError(status, detail)), LATENCY_MS));
}

const now = () => new Date().toISOString();

function me(): { id: number; username: string } | null {
  const id = mockAccounts.currentId;
  const a = id ? mockAccounts.byId(id) : undefined;
  return a ? { id: a.id, username: a.username } : null;
}

function role(clubId: number, userId: number | undefined) {
  return mockDb().memberships.find((m) => m.club_id === clubId && m.user_id === userId)?.role ?? null;
}

const isMember = (clubId: number) => role(clubId, me()?.id) !== null;
const isManager = (clubId: number) => {
  const r = role(clubId, me()?.id);
  return r === "club_owner" || r === "club_moderator";
};
const isOwner = (clubId: number) => role(clubId, me()?.id) === "club_owner";
/** Admin, or the club's assigned platform moderator, who is not a member (backend `bypasses_spoiler_gate`). */
const isStaffViewer = (clubId: number) => !isMember(clubId) && staffHasClubAccess(clubId, me()?.id);

/** Same answer as the backend for clubs the user cannot see. */
/** "view" = read-only access: members, plus admins and the assigned platform moderator (backend `can_view_club`). */
function guard(clubId: number, need: "view" | "member" | "manager" | "owner" = "member"): Promise<never> | null {
  roomDb(); // makes sure the club room's extra members exist in the shared store
  if (!me()) return fail(401, "Not authenticated");
  const club = mockDb().clubs.find((c) => c.id === clubId && !c.is_archived);
  if (!club) return fail(404, "Club not found");
  if (need === "view" && isStaffViewer(clubId)) return null;
  if (!isMember(clubId)) return club.club_type === "public" ? fail(403, "Not a club member") : fail(404, "Club not found");
  if (need === "manager" && !isManager(clubId)) return fail(403, "Only the owner or moderators can do this");
  if (need === "owner" && !isOwner(clubId)) return fail(403, "Only the owner can do this");
  return null;
}

function milestonesOf(sessionId: number): GetMilestone[] {
  return mockDb()
    .milestones.filter((m) => m.session_id === sessionId)
    .sort((a, b) => a.order_index - b.order_index);
}

function myProgressRow(sessionId: number): GetMilestoneProgress | undefined {
  const id = me()?.id;
  return roomDb().progress.find((p) => p.session_id === sessionId && p.user_id === id);
}

/** Backend rule: open when finished, or the milestone is not past the reached one. */
function milestoneOpen(milestoneId: number | null): boolean {
  if (milestoneId == null) return true;
  const m = mockDb().milestones.find((x) => x.id === milestoneId);
  if (!m) return true;
  const p = myProgressRow(m.session_id);
  if (!p) return false;
  if (p.is_finished) return true;
  const reached = mockDb().milestones.find((x) => x.id === p.milestone_id);
  return !!reached && m.order_index <= reached.order_index;
}

function threadOf(threadId: number): GetThread | undefined {
  return roomDb().threads.find((t) => t.id === threadId);
}

function threadClub(thread: GetThread): number | null {
  if (thread.is_general) return (thread as GetThread & { club_id?: number }).club_id ?? 1;
  const s = mockDb().sessions.find((x) => x.id === thread.session_id);
  return s?.club_id ?? null;
}

function stripBody(p: GetPost): PostOrPartial {
  const { body: _b, ...rest } = p;
  void _b;
  return rest;
}

/* ---------- sessions ---------- */

export const mockSessions: SessionsApi = {
  active: (clubId) => reply(mockDb().sessions.find((s) => s.club_id === clubId && s.status === "active") ?? null),
  list(clubId) {
    roomDb();
    return reply(
      mockDb()
        .sessions.filter((s) => s.club_id === clubId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  },
  milestones: (_clubId, sessionId) => reply(milestonesOf(sessionId)),
  create(clubId, { work_id, deadline }) {
    const user = me();
    if (!user) return fail(401, "Not authenticated");
    if (!isManager(clubId)) return fail(403, "Only the owner or moderators can start a session");
    const work = seedWorks.find((w) => w.id === work_id);
    if (!work) return fail(404, "Work not found");
    const session = mutate((db) => {
      const s: GetReadingSession = {
        id: nextId(db),
        club_id: clubId,
        club_name: db.clubs.find((c) => c.id === clubId)?.name ?? null,
        work_id,
        work_title: work.canonical_title,
        deadline,
        status: "active" as const,
        created_by_id: user.id,
        created_by_username: user.username,
        completed_at: null,
        created_at: now(),
      };
      db.sessions.push(s);
      if (db.extras[clubId]) db.extras[clubId].workId = work_id;
      return s;
    });
    return reply(session);
  },
  complete(clubId, sessionId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    mutate((db) => {
      const s = db.sessions.find((x) => x.id === sessionId && x.club_id === clubId);
      if (s) {
        s.status = "completed";
        s.completed_at = now();
      }
      if (db.extras[clubId]) db.extras[clubId].workId = null;
    });
    return reply(undefined);
  },
  createMilestone(clubId, sessionId, body) {
    if (!isManager(clubId)) return fail(403, "Only the owner or moderators can edit the schedule");
    const m = mutate((db) => {
      const t = now();
      const row: GetMilestone = { id: nextId(db), session_id: sessionId, ...body, created_at: t, updated_at: t };
      db.milestones.push(row);
      return row;
    });
    return reply(m);
  },
  updateMilestone(clubId, sessionId, milestoneId, body) {
    const g = guard(clubId, "manager");
    if (g) return g;
    mutate((db) => {
      const row = db.milestones.find((m) => m.id === milestoneId && m.session_id === sessionId);
      if (row) Object.assign(row, Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null)), { updated_at: now() });
    });
    return reply(undefined);
  },
  deleteMilestone(clubId, sessionId, milestoneId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    if (roomDb().progress.some((p) => p.milestone_id === milestoneId && p.session_id === sessionId)) {
      // The backend refuses too: progress rows point at the milestone.
      return fail(409, "Milestone has member progress");
    }
    mutate((db) => {
      db.milestones = db.milestones.filter((m) => m.id !== milestoneId);
    });
    return reply(undefined);
  },
  myProgress(clubId, sessionId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(myProgressRow(sessionId) ?? null);
  },
  membersProgress(clubId, sessionId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().progress.filter((p) => p.session_id === sessionId));
  },
  setProgress(clubId, sessionId, target) {
    const g = guard(clubId);
    if (g) return g;
    const user = me()!;
    const stones = milestonesOf(sessionId);
    if (stones.length === 0) return fail(409, "Session has no milestones");
    const milestone = target === "finished" ? stones[stones.length - 1] : stones.find((m) => m.id === target.milestoneId);
    if (!milestone) return fail(404, "Milestone not found");
    const row = roomMutate((db) => {
      let p = db.progress.find((x) => x.session_id === sessionId && x.user_id === user.id);
      if (!p) {
        p = {
          id: roomNextId(db),
          session_id: sessionId,
          milestone_id: milestone.id,
          milestone_label: milestone.label,
          user_id: user.id,
          username: user.username,
          is_finished: false,
          created_at: now(),
          updated_at: now(),
        };
        db.progress.push(p);
      }
      p.milestone_id = milestone.id;
      p.milestone_label = milestone.label;
      p.is_finished = target === "finished";
      p.updated_at = now();
      return p;
    });
    return reply(row);
  },
  prompts(clubId, _sessionId, milestoneId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().prompts.filter((p) => p.milestone_id === milestoneId));
  },
  createPrompt(clubId, _sessionId, milestoneId, text) {
    const g = guard(clubId, "manager");
    if (g) return g;
    const user = me()!;
    const row = roomMutate((db) => {
      const m = mockDb().milestones.find((x) => x.id === milestoneId);
      const p = {
        id: roomNextId(db),
        milestone_id: milestoneId,
        milestone_label: m?.label ?? null,
        created_by_id: user.id,
        created_by_username: user.username,
        text,
        created_at: now(),
        updated_at: now(),
      };
      db.prompts.push(p);
      return p;
    });
    return reply(row);
  },
  updatePrompt(clubId, _sessionId, _milestoneId, promptId, text) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      const p = db.prompts.find((x) => x.id === promptId);
      if (p) {
        p.text = text;
        p.updated_at = now();
      }
    });
    return reply(undefined);
  },
  deletePrompt(clubId, _sessionId, _milestoneId, promptId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      db.prompts = db.prompts.filter((x) => x.id !== promptId);
    });
    return reply(undefined);
  },
  // [pending backend] Malika's personal reading of "O'tkan kunlar" is ahead of the club.
  // Personal reading from the library (phase 6): the page reached = sum of the daily logs.
  personalPage: (workId) => mockLibraryApi.progress.current(workId).then((p) => (p?.pages_read ? p.pages_read : null), () => null),
};

/* ---------- threads ---------- */

function clubThreads(clubId: number): GetThread[] {
  const sessionIds = new Set(mockDb().sessions.filter((s) => s.club_id === clubId).map((s) => s.id));
  return roomDb().threads.filter((t) => (t.is_general ? threadClub(t) === clubId : sessionIds.has(t.session_id ?? -1)));
}

function postsGuard(thread: GetThread, clubId: number, need: "view" | "member" | "manager" = "member") {
  const g = guard(clubId, need);
  if (g) return g;
  if (!threadOf(thread.id)) return fail(404, "Thread not found");
  return null;
}

export const mockThreads: ThreadsApi = {
  general(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(clubThreads(clubId).filter((t) => t.is_general));
  },
  // [pending backend] the backend answers 403 for unreached milestones; mocks list the titles (design K-Discussions).
  forMilestone(clubId, sessionId, milestoneId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().threads.filter((t) => t.session_id === sessionId && t.milestone_id === milestoneId));
  },
  get(clubId, threadId) {
    const g = guard(clubId, "view");
    if (g) return g;
    const t = clubThreads(clubId).find((x) => x.id === threadId);
    return t ? reply(t) : fail(404, "Thread not found");
  },
  create(clubId, { title, milestone }) {
    const g = guard(clubId);
    if (g) return g;
    const user = me()!;
    if (!title.trim()) return fail(422, "Title is required");
    if (title.length > THREAD_TITLE_MAX) return fail(422, "Title is too long");
    const row = roomMutate((db) => {
      const t: GetThread & { club_id: number } = {
        id: roomNextId(db),
        club_id: clubId,
        session_id: milestone?.sessionId ?? null,
        milestone_id: milestone?.milestoneId ?? null,
        is_general: milestone === null,
        title: title.trim(),
        created_by_id: user.id,
        created_by_username: user.username,
        is_locked: false,
        is_pinned: false,
        created_at: now(),
        updated_at: now(),
      };
      db.threads.push(t);
      return t;
    });
    const { club_id: _c, ...thread } = row;
    void _c;
    return reply(thread);
  },
  rename(thread, clubId, title) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    if (thread.created_by_id !== me()?.id && !isManager(clubId)) return fail(403, "Not the thread owner");
    roomMutate((db) => {
      const t = db.threads.find((x) => x.id === thread.id)!;
      t.title = title.trim();
      t.updated_at = now();
    });
    return reply(undefined);
  },
  setLocked(thread, clubId, locked) {
    const g = postsGuard(thread, clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      db.threads.find((x) => x.id === thread.id)!.is_locked = locked;
    });
    return reply(undefined);
  },
  setPinned(thread, clubId, pinned) {
    const g = postsGuard(thread, clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      db.threads.find((x) => x.id === thread.id)!.is_pinned = pinned;
    });
    return reply(undefined);
  },
  remove(thread, clubId) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    if (thread.created_by_id !== me()?.id && !isManager(clubId)) return fail(403, "Not the thread owner");
    roomMutate((db) => {
      db.threads = db.threads.filter((x) => x.id !== thread.id);
      db.posts = db.posts.filter((p) => p.thread_id !== thread.id);
    });
    return reply(undefined);
  },
  posts(thread, clubId) {
    const g = postsGuard(thread, clubId, "view");
    if (g) return g;
    const open = isStaffViewer(clubId) || milestoneOpen(thread.milestone_id);
    const list = roomDb()
      .posts.filter((p) => p.thread_id === thread.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((p) => (open ? p : stripBody(p)));
    return reply(list);
  },
  revealPost(thread, clubId, postId) {
    const g = postsGuard(thread, clubId, "view");
    if (g) return g;
    const p = roomDb().posts.find((x) => x.id === postId && x.thread_id === thread.id);
    return p ? reply(p) : fail(404, "Post not found");
  },
  createPost(thread, clubId, body) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    if (threadOf(thread.id)?.is_locked) return fail(409, "Thread is locked");
    if (!body.body.trim()) return fail(422, "Body is required");
    if (body.body.length > POST_BODY_MAX) return fail(422, "Body is too long");
    if (body.parent_post_id && !roomDb().posts.some((p) => p.id === body.parent_post_id)) return fail(404, "Post not found");
    const user = me()!;
    const row = roomMutate((db) => {
      const p: GetPost = {
        id: roomNextId(db),
        thread_id: thread.id,
        parent_post_id: body.parent_post_id ?? null,
        author_id: user.id,
        author_username: user.username,
        title: body.title,
        body: body.body,
        is_spoiler: body.is_spoiler,
        edited_at: null,
        deleted_at: null,
        created_at: now(),
      };
      db.posts.push(p);
      const t = db.threads.find((x) => x.id === thread.id);
      if (t) t.updated_at = p.created_at;
      return p;
    });
    return reply(row);
  },
  updatePost(thread, clubId, postId, body) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    const p = roomDb().posts.find((x) => x.id === postId);
    if (!p) return fail(404, "Post not found");
    if (p.author_id !== me()?.id) return fail(403, "Not the post owner");
    if (threadOf(thread.id)?.is_locked) return fail(409, "Thread is locked");
    if (body.body != null && body.body.length > POST_BODY_MAX) return fail(422, "Body is too long");
    roomMutate((db) => {
      const row = db.posts.find((x) => x.id === postId)!;
      if (body.title != null) row.title = body.title;
      if (body.body != null) row.body = body.body;
      if (body.is_spoiler != null) row.is_spoiler = body.is_spoiler;
      row.edited_at = now();
    });
    return reply(undefined);
  },
  deletePost(thread, clubId, postId) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    const p = roomDb().posts.find((x) => x.id === postId);
    if (!p) return fail(404, "Post not found");
    if (p.author_id !== me()?.id && !isManager(clubId)) return fail(403, "Not the post owner");
    roomMutate((db) => {
      const hasReplies = db.posts.some((x) => x.parent_post_id === postId);
      if (hasReplies) {
        const row = db.posts.find((x) => x.id === postId)!;
        row.deleted_at = now();
        row.body = "";
      } else {
        db.posts = db.posts.filter((x) => x.id !== postId);
      }
      db.reactions = db.reactions.filter((r) => r.post_id !== postId);
    });
    return reply(undefined);
  },
  reactions(thread, clubId, postId) {
    const g = postsGuard(thread, clubId, "view");
    if (g) return g;
    return reply(roomDb().reactions.filter((r) => r.post_id === postId));
  },
  react(thread, clubId, postId, emoji) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    const user = me()!;
    if (roomDb().reactions.some((r) => r.post_id === postId && r.user_id === user.id && r.emoji === emoji)) {
      return fail(409, "Reaction already exists");
    }
    const row = roomMutate((db) => {
      const r = { id: roomNextId(db), post_id: postId, user_id: user.id, username: user.username, emoji };
      db.reactions.push(r);
      return r;
    });
    return reply(row);
  },
  unreact(thread, clubId, _postId, reactionId) {
    const g = postsGuard(thread, clubId);
    if (g) return g;
    roomMutate((db) => {
      db.reactions = db.reactions.filter((r) => !(r.id === reactionId && r.user_id === me()?.id));
    });
    return reply(undefined);
  },
};

/* ---------- activities ---------- */

function eventsOf(clubId: number): GetClubEvent[] {
  return roomDb()
    .events.filter((e) => e.club_id === clubId)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}

function closeExpiredPolls() {
  const t = Date.now();
  if (!roomDb().polls.some((p) => p.status === "active" && new Date(p.closes_at).getTime() < t)) return;
  roomMutate((db) => {
    for (const p of db.polls) if (p.status === "active" && new Date(p.closes_at).getTime() < t) p.status = "closed";
  });
}

export const mockActivities: ActivitiesApi = {
  futureEvents(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(eventsOf(clubId).filter((e) => new Date(e.end_at).getTime() >= Date.now()));
  },
  allEvents(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(eventsOf(clubId));
  },
  event(clubId, eventId) {
    const g = guard(clubId, "view");
    if (g) return g;
    const e = eventsOf(clubId).find((x) => x.id === eventId);
    return e ? reply(e) : fail(404, "Event not found");
  },
  createEvent(clubId, body) {
    const g = guard(clubId, "manager");
    if (g) return g;
    if (new Date(body.end_at) <= new Date(body.start_at)) return fail(422, "End must be after start");
    const user = me()!;
    const row = roomMutate((db) => {
      const e: GetClubEvent = { ...body, id: roomNextId(db), club_id: clubId, created_by_id: user.id, created_by_username: user.username, created_at: now(), updated_at: now() };
      db.events.push(e);
      return e;
    });
    return reply(row);
  },
  updateEvent(clubId, eventId, body) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      const e = db.events.find((x) => x.id === eventId && x.club_id === clubId);
      if (e) Object.assign(e, body, { updated_at: now() });
    });
    return reply(undefined);
  },
  deleteEvent(clubId, eventId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      db.events = db.events.filter((x) => x.id !== eventId);
      db.rsvps = db.rsvps.filter((r) => r.event_id !== eventId);
    });
    return reply(undefined);
  },
  rsvps(clubId, eventId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().rsvps.filter((r) => r.event_id === eventId));
  },
  rsvpResults(clubId, eventId) {
    const g = guard(clubId, "view");
    if (g) return g;
    const counts: Record<string, number> = {};
    for (const r of roomDb().rsvps.filter((x) => x.event_id === eventId)) counts[r.response] = (counts[r.response] ?? 0) + 1;
    return reply(counts);
  },
  rsvp(clubId, eventId, status) {
    const g = guard(clubId);
    if (g) return g;
    const user = me()!;
    const row = roomMutate((db) => {
      let r = db.rsvps.find((x) => x.event_id === eventId && x.user_id === user.id);
      if (!r) {
        r = { id: roomNextId(db), event_id: eventId, user_id: user.id, username: user.username, response: status, created_at: now() };
        db.rsvps.push(r);
      }
      r.response = status;
      return r;
    });
    return reply(row);
  },
  reminder(clubId, eventId) {
    const g = guard(clubId, "view");
    if (g) return g;
    const key = `${me()!.id}:${eventId}`;
    const value = roomDb().reminders[key];
    return reply({ event_id: eventId, minutes_before: value === undefined ? null : value });
  },
  setReminder(clubId, eventId, minutesBefore) {
    const g = guard(clubId);
    if (g) return g;
    roomMutate((db) => {
      db.reminders[`${me()!.id}:${eventId}`] = minutesBefore;
    });
    return reply({ event_id: eventId, minutes_before: minutesBefore });
  },

  activePoll(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    closeExpiredPolls();
    return reply(roomDb().polls.find((p) => p.club_id === clubId && p.status === "active") ?? null);
  },
  polls(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    closeExpiredPolls();
    return reply(
      roomDb()
        .polls.filter((p) => p.club_id === clubId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  },
  pollDetails(clubId, pollId) {
    const g = guard(clubId, "view");
    if (g) return g;
    const d = roomDb().pollDetails[pollId];
    return reply({ poll_id: pollId, title: d?.title ?? "Keyingi kitob", description: d?.description ?? null });
  },
  createPoll(clubId, { closes_at, title, description, work_ids }) {
    const g = guard(clubId, "manager");
    if (g) return g;
    if (roomDb().polls.some((p) => p.club_id === clubId && p.status === "active")) return fail(409, "Club already has an active poll");
    if (new Date(closes_at).getTime() <= Date.now()) return fail(422, "Closing time must be in the future");
    const user = me()!;
    const poll = roomMutate((db) => {
      const p = {
        id: roomNextId(db),
        club_id: clubId,
        club_name: mockDb().clubs.find((c) => c.id === clubId)?.name ?? null,
        created_by_id: user.id,
        created_by_username: user.username,
        closes_at,
        status: "active" as const,
        created_at: now(),
        updated_at: now(),
      };
      db.polls.push(p);
      db.pollDetails[p.id] = { title: title.trim() || "Keyingi kitob", description: description?.trim() || null };
      for (const workId of work_ids) {
        const w = seedWorks.find((x) => x.id === workId);
        const c = { id: roomNextId(db), poll_id: p.id, work_id: workId, work_title: w?.canonical_title ?? null };
        db.candidates.push(c);
        db.nominations.push({
          id: roomNextId(db),
          poll_id: p.id,
          work_id: workId,
          work_title: c.work_title,
          nominated_by_id: user.id,
          nominated_by_username: user.username,
          status: "approved",
          candidate_id: c.id,
          created_at: now(),
        });
      }
      return p;
    });
    return reply(poll);
  },
  closePoll(clubId, pollId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      const p = db.polls.find((x) => x.id === pollId);
      if (p) {
        p.status = "closed";
        p.updated_at = now();
      }
    });
    return reply(undefined);
  },
  deletePoll(clubId, pollId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      db.polls = db.polls.filter((x) => x.id !== pollId);
    });
    return reply(undefined);
  },
  candidates(clubId, pollId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().candidates.filter((c) => c.poll_id === pollId));
  },
  addCandidate(clubId, pollId, workId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    if (roomDb().candidates.some((c) => c.poll_id === pollId && c.work_id === workId)) return fail(409, "Candidate already exists");
    const w = seedWorks.find((x) => x.id === workId);
    const row = roomMutate((db) => {
      const c = { id: roomNextId(db), poll_id: pollId, work_id: workId, work_title: w?.canonical_title ?? null };
      db.candidates.push(c);
      return c;
    });
    return reply(row);
  },
  votes(clubId, pollId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().votes.filter((v) => v.poll_id === pollId));
  },
  vote(clubId, pollId, candidateId) {
    const g = guard(clubId);
    if (g) return g;
    const poll = roomDb().polls.find((p) => p.id === pollId);
    if (!poll || poll.status !== "active") return fail(409, "Poll is closed");
    const user = me()!;
    const row = roomMutate((db) => {
      let v = db.votes.find((x) => x.poll_id === pollId && x.user_id === user.id);
      if (!v) {
        v = { id: roomNextId(db), poll_id: pollId, user_id: user.id, username: user.username, candidate_id: candidateId, created_at: now(), updated_at: now() };
        db.votes.push(v);
      }
      v.candidate_id = candidateId;
      v.updated_at = now();
      return v;
    });
    return reply(row);
  },
  pollResults(clubId, pollId) {
    const g = guard(clubId, "view");
    if (g) return g;
    const db = roomDb();
    return reply(
      db.candidates
        .filter((c) => c.poll_id === pollId)
        .map((c) => ({ candidate_id: c.id, work_id: c.work_id, work_title: c.work_title, vote_count: db.votes.filter((v) => v.candidate_id === c.id).length })),
    );
  },
  nominations(clubId, pollId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().nominations.filter((n) => n.poll_id === pollId));
  },
  nominate(clubId, pollId, workId) {
    const g = guard(clubId);
    if (g) return g;
    const db0 = roomDb();
    if (db0.polls.find((p) => p.id === pollId)?.status !== "active") return fail(409, "Poll is closed");
    if (db0.nominations.some((n) => n.poll_id === pollId && n.work_id === workId && n.status !== "rejected")) {
      return fail(409, "Book already nominated");
    }
    const user = me()!;
    const manager = isManager(clubId);
    const w = seedWorks.find((x) => x.id === workId);
    const row = roomMutate((db) => {
      const n = {
        id: roomNextId(db),
        poll_id: pollId,
        work_id: workId,
        work_title: w?.canonical_title ?? null,
        nominated_by_id: user.id,
        nominated_by_username: user.username,
        status: manager ? ("approved" as const) : ("pending" as const),
        candidate_id: null as number | null,
        created_at: now(),
      };
      if (manager) {
        const c = { id: roomNextId(db), poll_id: pollId, work_id: workId, work_title: n.work_title };
        db.candidates.push(c);
        n.candidate_id = c.id;
      }
      db.nominations.push(n);
      return n;
    });
    return reply(row);
  },
  reviewNomination(clubId, pollId, nominationId, approve) {
    const g = guard(clubId, "manager");
    if (g) return g;
    const n0 = roomDb().nominations.find((n) => n.id === nominationId && n.poll_id === pollId);
    if (!n0) return fail(404, "Nomination not found");
    const row = roomMutate((db) => {
      const n = db.nominations.find((x) => x.id === nominationId)!;
      n.status = approve ? "approved" : "rejected";
      if (approve && !n.candidate_id) {
        const c = { id: roomNextId(db), poll_id: pollId, work_id: n.work_id, work_title: n.work_title };
        db.candidates.push(c);
        n.candidate_id = c.id;
      }
      return n;
    });
    return reply(row);
  },
};

/* ---------- club admin ---------- */

function defaultSettings(clubId: number): ClubSettings {
  const q = mockDb().extras[clubId]?.joinQuestion ?? null;
  return {
    club_id: clubId,
    ask_join_question: !!q,
    join_question: q,
    members_can_invite: true,
    spoiler_protection: true,
    members_only_discussions: false,
  };
}

function personName(userId: number) {
  const a = mockAccounts.byId(userId);
  if (a) return { user_id: userId, username: a.username, fullname: a.fullname, avatar: null };
  const x = extraPeople.find((p) => p.id === userId);
  if (x) return { user_id: userId, username: x.username, fullname: x.fullname, avatar: null };
  const m = mockDb().memberships.find((r) => r.user_id === userId);
  return { user_id: userId, username: m?.username ?? null, fullname: null, avatar: null };
}

export const mockClubAdmin: ClubAdminApi = {
  leave(clubId) {
    const g = guard(clubId);
    if (g) return g;
    if (isOwner(clubId)) return fail(409, "Owner must transfer ownership before leaving");
    const id = me()!.id;
    mutate((db) => {
      db.memberships = db.memberships.filter((m) => !(m.club_id === clubId && m.user_id === id));
      const c = db.clubs.find((x) => x.id === clubId);
      if (c) c.member_count = Math.max(0, c.member_count - 1);
    });
    return reply(undefined);
  },
  kick(clubId, userId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    const target = role(clubId, userId);
    if (!target) return fail(404, "Member not found");
    if (target === "club_owner") return fail(403, "Can not kick the owner");
    if (target === "club_moderator" && !isOwner(clubId)) return fail(403, "Only the owner can remove moderators");
    mutate((db) => {
      db.memberships = db.memberships.filter((m) => !(m.club_id === clubId && m.user_id === userId));
      const c = db.clubs.find((x) => x.id === clubId);
      if (c) c.member_count = Math.max(0, c.member_count - 1);
    });
    return reply(undefined);
  },
  setModerator(clubId, userId, moderator) {
    const g = guard(clubId, "owner");
    if (g) return g;
    const target = role(clubId, userId);
    if (!target) return fail(404, "Member not found");
    if (target === "club_owner") return fail(409, "The owner is not a moderator");
    mutate((db) => {
      const m = db.memberships.find((r) => r.club_id === clubId && r.user_id === userId)!;
      m.role = moderator ? "club_moderator" : "member";
    });
    return reply(undefined);
  },
  transfer(clubId, userId) {
    const g = guard(clubId, "owner");
    if (g) return g;
    if (role(clubId, userId) !== "club_moderator") return fail(409, "New owner must be a moderator");
    const id = me()!.id;
    mutate((db) => {
      for (const m of db.memberships) {
        if (m.club_id !== clubId) continue;
        if (m.user_id === userId) m.role = "club_owner";
        else if (m.user_id === id) m.role = "club_moderator";
      }
      const c = db.clubs.find((x) => x.id === clubId);
      if (c) {
        c.owner_id = userId;
        c.owner_username = db.memberships.find((m) => m.club_id === clubId && m.user_id === userId)?.username ?? null;
      }
    });
    return reply(undefined);
  },
  archive(clubId) {
    const g = guard(clubId, "owner");
    if (g) return g;
    mutate((db) => {
      const c = db.clubs.find((x) => x.id === clubId);
      if (c) c.is_archived = true;
    });
    return reply(undefined);
  },
  joinRequests(clubId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomDb();
    return reply(
      mockDb()
        .joinRequests.filter((r) => r.club_id === clubId && r.status === "pending")
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  },
  reviewJoinRequest(requestId, accept) {
    const r = mockDb().joinRequests.find((x) => x.id === requestId);
    if (!r) return fail(404, "Join request not found");
    const g = guard(r.club_id, "manager");
    if (g) return g;
    if (r.status !== "pending") return fail(409, "Join request already handled");
    mutate((db) => {
      const row = db.joinRequests.find((x) => x.id === requestId)!;
      row.status = accept ? "accepted" : "rejected";
      row.updated_at = now();
      if (accept && !db.memberships.some((m) => m.club_id === row.club_id && m.user_id === row.user_id)) {
        db.memberships.push({
          id: nextId(db),
          club_id: row.club_id,
          club_name: row.club_name,
          user_id: row.user_id,
          username: row.username,
          role: "member",
          created_at: now(),
        });
        const c = db.clubs.find((x) => x.id === row.club_id);
        if (c) c.member_count += 1;
      }
    });
    return reply(undefined);
  },
  blocked(clubId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    return reply(roomDb().blocked.filter((b) => b.club_id === clubId));
  },
  block(clubId, userId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    const target = role(clubId, userId);
    if (target === "club_owner") return fail(403, "Can not block the owner");
    if (target === "club_moderator" && !isOwner(clubId)) return fail(403, "Only the owner can block moderators");
    if (roomDb().blocked.some((b) => b.club_id === clubId && b.user_id === userId)) return fail(409, "User already blocked");
    if (target) {
      mutate((db) => {
        db.memberships = db.memberships.filter((m) => !(m.club_id === clubId && m.user_id === userId));
        const c = db.clubs.find((x) => x.id === clubId);
        if (c) c.member_count = Math.max(0, c.member_count - 1);
      });
    }
    const row = roomMutate((db) => {
      const b = {
        id: roomNextId(db),
        user_id: userId,
        username: personName(userId).username,
        club_id: clubId,
        club_name: mockDb().clubs.find((c) => c.id === clubId)?.name ?? null,
      };
      db.blocked.push(b);
      return b;
    });
    return reply(row);
  },
  unblock(clubId, blockId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    roomMutate((db) => {
      db.blocked = db.blocked.filter((b) => b.id !== blockId);
    });
    return reply(undefined);
  },
  settings(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().settings[clubId] ?? defaultSettings(clubId));
  },
  updateSettings(clubId, body) {
    const g = guard(clubId, "owner");
    if (g) return g;
    const next = roomMutate((db) => {
      const s = { ...(db.settings[clubId] ?? defaultSettings(clubId)), ...body };
      db.settings[clubId] = s;
      return s;
    });
    // The join question is also what the join flow (phase 2) reads.
    mutate((db) => {
      if (db.extras[clubId]) db.extras[clubId].joinQuestion = next.ask_join_question ? next.join_question : null;
    });
    return reply(next);
  },
  notifyLevel(clubId) {
    const g = guard(clubId, "view");
    if (g) return g;
    return reply(roomDb().notify[`${me()!.id}:${clubId}`] ?? "all");
  },
  setNotifyLevel(clubId, level) {
    const g = guard(clubId);
    if (g) return g;
    roomMutate((db) => {
      db.notify[`${me()!.id}:${clubId}`] = level;
    });
    return reply(undefined);
  },
  complaints(clubId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    // Mock complaints are all about Qodiriy davrasi.
    return reply(clubId === 1 ? [...roomDb().complaints].sort((a, b) => b.created_at.localeCompare(a.created_at)) : []);
  },
  escalate(clubId, complaintId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    const c = roomDb().complaints.find((x) => x.id === complaintId);
    if (!c) return fail(404, "Complaint not found");
    if (c.is_escalated) return fail(400, "Complaint already escalated");
    roomMutate((db) => {
      db.complaints.find((x) => x.id === complaintId)!.is_escalated = true;
    });
    return reply(undefined);
  },
  report(body) {
    const user = me();
    if (!user) return fail(401, "Not authenticated");
    const row = roomMutate((db) => {
      const c = {
        id: roomNextId(db),
        reporter_id: user.id,
        reporter_username: user.username,
        ...body,
        status: "pending" as const,
        is_escalated: false,
        resolved_by_id: null,
        resolved_by_username: null,
        created_at: now(),
        resolved_at: null,
      };
      db.complaints.push(c);
      return c;
    });
    return reply(row);
  },
  moderationSummary(clubId) {
    const g = guard(clubId, "manager");
    if (g) return g;
    const pendingRequests = mockDb().joinRequests.filter((r) => r.club_id === clubId && r.status === "pending").length;
    const complaints = clubId === 1 ? roomDb().complaints : [];
    return reply({
      pending_join_requests: pendingRequests,
      pending_complaints: complaints.filter((c) => c.status === "pending").length,
      total_complaints: complaints.length,
    });
  },
  people(userIds) {
    return reply([...new Set(userIds)].map(personName));
  },
};
