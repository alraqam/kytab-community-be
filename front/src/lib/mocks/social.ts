/**
 * Phase 7 mocks: home feed, notifications, notification settings, profiles
 * and follows. Mutable state (follows, read flags, settings, RSVPs) lives in
 * localStorage under `kd.mock.social.v1`; activity is rebuilt from the seed on
 * every call so "2 soat oldin" stays true.
 */
import type { Api } from "@/lib/api/contract";
import { ApiError } from "@/lib/api/http";
import type {
  CurrentReading,
  FollowState,
  ClubActivityItem,
  FeedItemView,
  FollowUser,
  GetMembership,
  NotificationRowKey,
  NotificationSettings,
  NotificationView,
  ProfileAccess,
  ProfileActivity,
  ProfileBook,
  ProfileOverview,
  ProfileReading,
  ProfileVisibility,
} from "@/lib/api/types";
import { currentlyReading, reviewsByUser } from "./library";
import { mockAccounts } from "./accounts";
import { mockDb, mutate } from "./db";
import { seedClubExtras, seedClubs, seedFeed, seedNotifications, seedPageCounts, seedUsers, seedWorks } from "./seed";

const LATENCY_MS = 180;

function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS));
}

function fail(status: number, detail: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new ApiError(status, detail)), LATENCY_MS));
}

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const hoursAgo = (h: number) => minutesAgo(h * 60);
const daysAgo = (d: number) => minutesAgo(d * 1440);
const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
/** Yesterday (or N days ago) at a fixed Tashkent time. */
function dayAt(daysBack: number, hh: number, mm = 0): string {
  const d = new Date(Date.now() - daysBack * 86_400_000);
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(d);
  return new Date(`${ymd}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+05:00`).toISOString();
}

const me = () => mockAccounts.currentId ?? 0;
const fullname = (id: number) => mockAccounts.byId(id)?.fullname ?? seedUsers.find((u) => u.id === id)?.fullname ?? null;
const username = (id: number) => mockAccounts.byId(id)?.username ?? seedUsers.find((u) => u.id === id)?.username ?? null;
const clubName = (id: number) => seedClubs.find((c) => c.id === id)?.name ?? "";
const work = (id: number) => seedWorks.find((w) => w.id === id);
const authorOf = (id: number) => work(id)?.authors[0]?.name ?? null;

/* ---------- state ---------- */

const KEY = "kd.mock.social.v1";

interface SocialState {
  /** [follower, followed] — approved follows only. */
  follows: [number, number][];
  /** Follow requests waiting for approval. */
  requests: { id: number; from: number; to: number; created_at: string }[];
  readNotifications: number[];
  hiddenNotifications: number[];
  rsvps: Record<number, "yes" | "no" | "maybe">;
  settings: Record<number, NotificationSettings>;
}

function seedState(): SocialState {
  return {
    follows: [
      [1, 2], [1, 3], [1, 4],
      [2, 1], [3, 1], [5, 1], [7, 1],
      [2, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3],
      [3, 2], [3, 4], [3, 7],
      [4, 2], [6, 2], [8, 2],
    ],
    requests: seedRequests(),
    readNotifications: [],
    hiddenNotifications: [],
    rsvps: {},
    settings: {},
  };
}

/** Javohir and Bekzod are waiting for Malika's approval. */
function seedRequests(): SocialState["requests"] {
  const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  return [
    { id: 1, from: 4, to: 1, created_at: ago(3) },
    { id: 2, from: 8, to: 1, created_at: ago(30) },
  ];
}

let cache: SocialState | null = null;

function state(): SocialState {
  if (cache) return cache;
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as SocialState) : seedState();
  } catch {
    cache = seedState();
  }
  // State saved before follow requests existed.
  cache.requests ??= seedRequests();
  return cache;
}

function save<T>(fn: (s: SocialState) => T): T {
  const s = state();
  const result = fn(s);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
  return result;
}

const follows = (follower: number, followed: number) => state().follows.some(([a, b]) => a === follower && b === followed);
const requested = (from: number, to: number) => state().requests.some((r) => r.from === from && r.to === to);
const followStateOf = (viewer: number, userId: number): FollowState =>
  follows(viewer, userId) ? "following" : requested(viewer, userId) ? "requested" : "none";

/* ---------- privacy ---------- */

/** Profile visibility in mocks: Nodir is followers-only, Bekzod is private. */
const VISIBILITY: Record<number, ProfileVisibility> = { 6: "followers_only", 8: "private" };

/** A block ends every follow and follow request between the two users (as the backend does, FR-PRO-05). */
export function mockDropFollowsBetween(a: number, b: number): void {
  const between = (x: number, y: number) => (x === a && y === b) || (x === b && y === a);
  save((s) => {
    s.follows = s.follows.filter(([from, to]) => !between(from, to));
    s.requests = s.requests.filter((r) => !between(r.from, r.to));
  });
}

export function mockVisibility(userId: number): ProfileVisibility {
  return VISIBILITY[userId] ?? "public";
}

/** What the viewer may see of a profile (mirrors ProfileManager.get_profile). */
export function mockProfileAccess(viewerId: number, userId: number): ProfileAccess {
  if (viewerId === userId) return "full";
  const v = mockVisibility(userId);
  if (v === "private") return "private";
  if (v === "followers_only" && !follows(viewerId, userId)) return "followers_only";
  return "full";
}

/** Rejects like the backend when the viewer may not see the profile. */
export function mockProfileGate(userId: number): Promise<never> | null {
  const access = mockProfileAccess(me(), userId);
  if (access === "private") return fail(403, "Private profile error");
  if (access === "followers_only") return fail(403, "Not user follower");
  return null;
}

/* ---------- notifications ---------- */

/** Rich notifications from the design (K-Notifications). Ids start at 101. */
function designNotifications(userId: number): NotificationView[] {
  if (userId !== 1) return [];
  const base = { user_id: 1, username: "malika", is_read: false } as const;
  return [
    {
      ...base,
      id: 101,
      club_id: 6,
      club_name: "English Classics Club",
      category: "club_invite",
      title: "Dilnoza K. sizni English Classics Club yopiq klubiga taklif qildi.",
      body: null,
      object_type: "invitation",
      object_id: 1,
      created_at: hoursAgo(1),
      actor_id: 7,
      actor_username: "dilnoza",
      actor_fullname: "Dilnoza K.",
    },
    {
      ...base,
      id: 102,
      club_id: 1,
      club_name: "Qodiriy davrasi",
      category: "mention",
      title: "Sardor T. sizni «Birinchi taassurotlar» mavzusida eslatdi",
      body: null,
      object_type: "post",
      object_id: 4,
      created_at: hoursAgo(3),
      actor_id: 2,
      actor_username: "sardor",
      actor_fullname: "Sardor T.",
      milestone_label: "3-bosqich",
      locked: true,
    },
    {
      ...base,
      id: 103,
      club_id: 1,
      club_name: "Qodiriy davrasi",
      category: "event_reminder",
      title: "Eslatma: «Birinchi yarim — onlayn suhbat» yakshanba 20:00 da. Siz boraman dedingiz.",
      body: null,
      object_type: "event",
      object_id: 1,
      created_at: hoursAgo(5),
      starts_at: "2026-11-15T20:00:00+05:00",
    },
    {
      ...base,
      id: 104,
      club_id: 1,
      club_name: "Qodiriy davrasi",
      category: "milestone_date_reached",
      title: "2-bosqich muddati — 10-noyabr. Jadvalga ko'ra 184-betgacha o'qish kerak, siz 150-betdasiz.",
      body: null,
      object_type: "milestone",
      object_id: 2,
      created_at: dayAt(1, 19),
    },
    {
      ...base,
      id: 105,
      club_id: 1,
      club_name: "Qodiriy davrasi",
      category: "poll_opening",
      title: "So'rovnoma ochildi: «Keyingi kitob?» — 20-noyabrgacha ovoz bering.",
      body: null,
      object_type: "poll",
      object_id: 1,
      created_at: dayAt(1, 12, 30),
    },
    {
      ...base,
      id: 106,
      club_id: 3,
      club_name: "Tungi fantastika",
      category: "join_approval",
      title: "Tungi fantastika klubiga so'rovingiz qabul qilindi. Xush kelibsiz!",
      body: null,
      object_type: "club",
      object_id: 3,
      is_read: true,
      created_at: daysAgo(4),
    },
    {
      ...base,
      id: 107,
      club_id: 1,
      club_name: "Qodiriy davrasi",
      category: "general",
      title: "Aziza N. mavzungizga javob yozdi: «Tanishaylik: Qodiriyni birinchi marta qachon o'qigansiz?»",
      body: null,
      object_type: "post",
      object_id: 8,
      is_read: true,
      created_at: daysAgo(5),
      actor_id: 3,
      actor_username: "aziza",
      actor_fullname: "Aziza N.",
      quote: "Maktabda, 9-sinfda. Lekin haqiqiy ma'nosini endi tushunyapman.",
    },
    {
      ...base,
      id: 108,
      club_id: null,
      club_name: null,
      category: "general",
      title: "Kamola R. sizni kuzata boshladi.",
      body: null,
      object_type: null,
      object_id: null,
      is_read: true,
      created_at: daysAgo(12),
      actor_id: 5,
      actor_username: "kamola",
      actor_fullname: "Kamola R.",
    },
  ];
}

const seededIds = new Set(seedNotifications.map((n) => n.id));

function allNotifications(): NotificationView[] {
  const userId = me();
  const s = state();
  const design = designNotifications(userId).map((n) => ({ ...n, is_read: n.is_read || s.readNotifications.includes(n.id) }));
  // Notifications created by other mock actions (not the old seed rows, which the design ones replace).
  const created = mockDb().notifications.filter((n) => n.user_id === userId && !seededIds.has(n.id));
  return [...design, ...created]
    .filter((n) => !s.hiddenNotifications.includes(n.id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/* ---------- notification settings ---------- */

const ON = { in_app: true, email: true, push: true };

function defaultSettings(userId: number): NotificationSettings {
  const memberships = mockDb().memberships.filter((m) => m.user_id === userId);
  const channels: Record<NotificationRowKey, NotificationSettings["channels"][NotificationRowKey]> = {
    invites: { ...ON },
    mentions: { ...ON },
    replies: { in_app: true, email: false, push: true },
    milestone_opened: { in_app: true, email: false, push: false },
    milestone_deadline: { ...ON },
    events: { ...ON },
    polls: { in_app: true, email: false, push: true },
    join_requests: { in_app: true, email: true, push: false },
  };
  return {
    muted_all: false,
    quiet_hours: { enabled: true, start: "23:00", end: "08:00" },
    channels,
    clubs: memberships.map((m, i) => ({
      club_id: m.club_id,
      club_name: m.club_name ?? clubName(m.club_id),
      role: m.role,
      member_count: mockDb().clubs.find((c) => c.id === m.club_id)?.member_count ?? null,
      mode: i === 1 ? "digest" : "all",
    })),
    digest: { frequency: "weekly", day: 6, time: "09:00" },
  };
}

function currentSettings(userId: number): NotificationSettings {
  const saved = state().settings[userId];
  const fresh = defaultSettings(userId);
  if (!saved) return fresh;
  // Keep the club list in sync with memberships (joined / left since saving).
  const modes = new Map(saved.clubs.map((c) => [c.club_id, c.mode]));
  return { ...saved, clubs: fresh.clubs.map((c) => ({ ...c, mode: modes.get(c.club_id) ?? "all" })) };
}

/* ---------- feed ---------- */

function feedItems(): FeedItemView[] {
  return seedFeed.map((f) => ({
    ...f,
    contains_spoiler: false,
    actor_fullname: f.actor_id ? fullname(f.actor_id) : null,
  }));
}

function clubActivity(userId: number): ClubActivityItem[] {
  const myClubs = new Set(mockDb().memberships.filter((m) => m.user_id === userId).map((m) => m.club_id));
  const who = (id: number) => ({ actor_id: id, actor_username: username(id), actor_fullname: fullname(id) });
  const items: ClubActivityItem[] = [
    {
      id: "thread-1",
      kind: "thread",
      created_at: hoursAgo(2),
      club_id: 1,
      club_name: clubName(1),
      ...who(2),
      thread_id: 1,
      thread_title: "Otabekning Marg'ilonga safari — sizga qaysi lavha yoqdi?",
      milestone_id: 2,
      milestone_label: "2-bosqich",
      reply_count: 14,
      participant_names: ["Aziza N.", "Kamola R."],
    },
    {
      id: "milestone-3-3",
      kind: "milestone_opened",
      created_at: hoursAgo(4),
      club_id: 3,
      club_name: clubName(3),
      actor_id: null,
      actor_username: null,
      actor_fullname: null,
      milestone_id: 13,
      milestone_label: "3-bosqich",
      reached: true,
      thread_count: 4,
    },
    {
      id: "post-6",
      kind: "post",
      created_at: hoursAgo(5),
      club_id: 1,
      club_name: clubName(1),
      ...who(5),
      thread_id: 3,
      thread_title: "Birinchi taassurotlar",
      milestone_id: 3,
      milestone_label: "3-bosqich",
      locked: true,
      unlock_page: 276,
      body: null,
    },
    {
      id: "event-1",
      kind: "event",
      created_at: dayAt(1, 18),
      club_id: 1,
      club_name: clubName(1),
      ...who(1),
      event_id: 1,
      event_title: "Birinchi yarim — onlayn suhbat",
      start_at: "2026-11-15T20:00:00+05:00",
      going_count: 12 + (state().rsvps[1] === "yes" ? 1 : 0),
      my_rsvp: state().rsvps[1] ?? null,
    },
    {
      id: "poll-1",
      kind: "poll",
      created_at: dayAt(1, 12, 30),
      club_id: 1,
      club_name: clubName(1),
      ...who(1),
      poll_id: 1,
      poll_title: "O'tkan kunlardan keyin nima o'qiymiz?",
      candidate_count: 4,
      closes_at: "2026-11-20T23:59:00+05:00",
      voted: false,
    },
    {
      id: "finished-3-3",
      kind: "finished",
      created_at: daysAgo(2),
      club_id: 3,
      club_name: clubName(3),
      ...who(3),
      work_id: 3,
      work_title: "Solaris",
      rating: 5,
    },
  ];
  return items.filter((i) => myClubs.has(i.club_id));
}

/** Personal progress per club in mocks (club id → [milestone, percent]). */
/** Days until the current stage's date, per club (orders the home hero card). */
const CLUB_DEADLINE: Record<number, number> = { 1: 2, 3: 5, 4: 9 };

const CLUB_PROGRESS: Record<number, [string, number]> = {
  1: ["2-bosqich", 41],
  3: ["3-bosqich", 66],
  4: ["1-bosqich", 14],
};

/* ---------- profiles ---------- */

function memberships(userId: number): GetMembership[] {
  return mockDb().memberships.filter((m) => m.user_id === userId);
}

/** Clubs shown on profiles: Aziza's are from the design; others come from memberships. */
function profileClubs(userId: number) {
  if (userId === 3) {
    return [
      { club_id: 1, club_name: clubName(1), role: "club_moderator" as const },
      { club_id: 3, club_name: clubName(3), role: "member" as const },
      { club_id: 4, club_name: clubName(4), role: "member" as const },
      { club_id: 6, club_name: clubName(6), role: "member" as const },
    ];
  }
  return memberships(userId).map((m) => ({ club_id: m.club_id, club_name: m.club_name ?? clubName(m.club_id), role: m.role }));
}

function reading(workId: number, clubId: number | null, milestone: string | null, progress: number | null): ProfileReading {
  return {
    work_id: workId,
    work_title: work(workId)?.canonical_title ?? "",
    author: authorOf(workId),
    club_id: clubId,
    club_name: clubId ? clubName(clubId) : null,
    milestone_label: milestone,
    progress,
  };
}

const book = (workId: number): ProfileBook => ({ work_id: workId, work_title: work(workId)?.canonical_title ?? "", author: authorOf(workId) });

const FINISHED: Record<number, { list: number[]; total: number; goal: number | null; reviews: number }> = {
  1: { list: [7, 18, 12, 20], total: 14, goal: 24, reviews: 31 },
  2: { list: [2, 12, 17], total: 9, goal: 20, reviews: 18 },
  3: { list: [7, 8, 9, 21, 16], total: 23, goal: 30, reviews: 112 },
  4: { list: [3, 5], total: 6, goal: null, reviews: 4 },
};

function overview(userId: number): ProfileOverview {
  const clubs = profileClubs(userId);
  const fin = FINISHED[userId] ?? { list: [], total: 0, goal: null, reviews: 0 };
  let readingList: ProfileReading[];
  let activity: ProfileActivity[];
  if (userId === 3 || userId === 1) {
    readingList = [reading(1, 1, "3-bosqich", userId === 3 ? 72 : 41), reading(3, 3, "3-bosqich", 66)];
    activity = [
      {
        id: "a1",
        kind: "reply",
        created_at: hoursAgo(2),
        club_id: 1,
        club_name: clubName(1),
        thread_id: 1,
        thread_title: "Otabekning Marg'ilonga safari",
        milestone_label: "2-bosqich",
        locked: false,
        unlock_page: null,
        body: "Men bu qismni bir o'tirishda o'qib tugatdim. Muallifning tili ham o'zgargandek.",
      },
      {
        id: "a2",
        kind: "reply",
        created_at: dayAt(1, 21),
        club_id: 1,
        club_name: clubName(1),
        thread_id: 3,
        thread_title: "Birinchi taassurotlar",
        milestone_label: "3-bosqich",
        // The viewer (Malika) is still on 2-bosqich, so others' 3-bosqich posts stay closed.
        locked: me() !== userId,
        unlock_page: 276,
        body: me() !== userId ? null : "Kumushning maktubi meni yig'latdi. Bu sahnani hech kutmagan edim.",
      },
      { id: "a3", kind: "finished", created_at: daysAgo(2), work_id: 3, work_title: "Solaris", rating: 5 },
    ];
  } else {
    readingList = clubs.slice(0, 2).flatMap((c) => {
      const w = seedClubExtras[c.club_id]?.workId;
      return w ? [reading(w, c.club_id, "1-bosqich", 20)] : [];
    });
    activity = clubs.slice(0, 2).map((c, i) => ({
      id: `j${c.club_id}`,
      kind: "joined" as const,
      created_at: daysAgo(6 + i * 9),
      club_id: c.club_id,
      club_name: c.club_name,
    }));
  }
  return {
    clubs,
    reading: readingList,
    finished: fin.list.map(book),
    finished_total: fin.total,
    activity,
    reviews: reviewsByUser(userId),
  };
}

function followUser(userId: number): FollowUser {
  const viewer = me();
  return {
    user_id: userId,
    username: username(userId),
    fullname: fullname(userId),
    bio: seedUsers.find((u) => u.id === userId)?.bio ?? null,
    follow_state: followStateOf(viewer, userId),
  };
}

function listGate(userId: number): Promise<never> | null {
  return userId === me() ? null : mockProfileGate(userId);
}

/* ---------- adapter parts ---------- */

export const socialMocks: Pick<Api, "notifications" | "feed" | "social"> = {
  notifications: {
    list: () => reply(allNotifications()),
    unreadCount: () => reply(allNotifications().filter((n) => !n.is_read).length),
    markRead(id) {
      if (id > 100 && id < 1000) save((s) => void (s.readNotifications.includes(id) || s.readNotifications.push(id)));
      else
        mutate((db) => {
          const n = db.notifications.find((x) => x.id === id);
          if (n) n.is_read = true;
        });
      return reply(undefined);
    },
    markAllRead() {
      const ids = allNotifications().map((n) => n.id);
      save((s) => (s.readNotifications = [...new Set([...s.readNotifications, ...ids])]));
      mutate((db) => db.notifications.filter((n) => n.user_id === me()).forEach((n) => (n.is_read = true)));
      return reply(undefined);
    },
    settings: () => reply(currentSettings(me())),
    saveSettings(settings) {
      save((s) => (s.settings[me()] = structuredClone(settings)));
      return reply(currentSettings(me()));
    },
  },

  feed: {
    home({ page = 1, size = 20 } = {}) {
      const all = feedItems().filter((f) => f.actor_id != null && follows(me(), f.actor_id) && mockVisibility(f.actor_id) !== "private");
      const start = (page - 1) * size;
      const totalPages = Math.max(1, Math.ceil(all.length / size));
      return reply({
        items: all.slice(start, start + size),
        page,
        size,
        total_items: all.length,
        total_pages: totalPages,
        has_next_page: page < totalPages,
      });
    },
    clubActivity: () => reply(clubActivity(me())),
    summary() {
      const userId = me();
      const clubs = memberships(userId).map((m) => {
        const workId = seedClubExtras[m.club_id]?.workId ?? null;
        const [milestone, progress] = CLUB_PROGRESS[m.club_id] ?? ["1-bosqich", 8];
        return {
          club_id: m.club_id,
          club_name: m.club_name ?? clubName(m.club_id),
          role: m.role,
          work_id: workId,
          work_title: workId ? (work(workId)?.canonical_title ?? null) : null,
          milestone_label: workId ? milestone : null,
          progress: workId ? progress : null,
        };
      });
      const inQodiriy = clubs.some((c) => c.club_id === 1);
      // Hero card = the "O'qiyapman" shelf plus the books the user's clubs are reading (each once).
      // A shelf book a club is reading carries the club's stage. Club stages by nearest date first,
      // then the rest by latest progress.
      const shelf = currentlyReading(userId);
      const reading: CurrentReading[] = shelf.map((p) => {
        const club = clubs.find((c) => c.work_id === p.work.id);
        const pages = p.total_pages ?? seedPageCounts[p.work.id] ?? null;
        const stage = club ? Number(/\d+/.exec(club.milestone_label ?? "")?.[0] ?? 1) : 0;
        return {
          club_id: club?.club_id ?? null,
          club_name: club?.club_name ?? null,
          work_id: p.work.id,
          work_title: p.work.canonical_title,
          cover_url: p.work.cover_url,
          author: authorOf(p.work.id),
          milestone_label: club?.milestone_label ?? null,
          target_page: club && pages ? Math.round((pages / 4) * stage) : null,
          target_date: club ? daysFromNow(CLUB_DEADLINE[club.club_id] ?? 6) : null,
          pages_read: p.pages_read,
          total_pages: p.total_pages,
          progress: p.percent ?? 0,
          updated_at: p.updated_at,
        };
      });
      for (const club of clubs) {
        if (!club.work_id || !club.work_title || reading.some((r) => r.work_id === club.work_id)) continue;
        const pages = seedPageCounts[club.work_id] ?? null;
        const stage = Number(/\d+/.exec(club.milestone_label ?? "")?.[0] ?? 1);
        reading.push({
          club_id: club.club_id,
          club_name: club.club_name,
          work_id: club.work_id,
          work_title: club.work_title,
          author: authorOf(club.work_id),
          milestone_label: club.milestone_label,
          target_page: pages ? Math.round((pages / 4) * stage) : null,
          target_date: daysFromNow(CLUB_DEADLINE[club.club_id] ?? 6),
          progress: club.progress ?? 0,
        });
      }
      reading.sort((x, y) =>
        x.target_date && y.target_date
          ? x.target_date.localeCompare(y.target_date)
          : x.target_date
            ? -1
            : y.target_date
              ? 1
              : (y.updated_at ?? "").localeCompare(x.updated_at ?? ""),
      );
      return reply({
        reading,
        clubs,
        new_posts: inQodiriy ? 7 : 0,
        new_polls: inQodiriy ? 1 : 0,
      });
    },
    rsvp(_clubId, eventId, status) {
      save((s) => (s.rsvps[eventId] = status));
      return reply(undefined);
    },
  },

  social: {
    resolveUser(handle) {
      const key = handle.trim().toLowerCase().replace(/^@/, "");
      const account = /^\d+$/.test(key) ? mockAccounts.byId(Number(key)) : mockAccounts.find(key);
      return account ? reply(account.id) : fail(404, "User not found");
    },
    stats(userId) {
      const gate = listGate(userId);
      if (gate) return gate;
      const fin = FINISHED[userId] ?? { total: 0, goal: null, reviews: 0 };
      const s = state();
      return reply({
        club_count: profileClubs(userId).length,
        current_year_books_read: fin.total,
        current_year_goal_target: fin.goal,
        reviews_written: fin.reviews,
        followers_count: s.follows.filter(([, b]) => b === userId).length,
        following_count: s.follows.filter(([a]) => a === userId).length,
      });
    },
    overview(userId) {
      return listGate(userId) ?? reply(overview(userId));
    },
    followState: (userId) => reply(followStateOf(me(), userId)),
    follow(userId) {
      const viewer = me();
      if (viewer === userId) return fail(400, "Cannot follow yourself");
      if (follows(viewer, userId)) return fail(409, "Already following this user");
      if (requested(viewer, userId)) return fail(409, "Follow request already sent");
      // Public profiles are followed at once; the others approve a request.
      if (mockVisibility(userId) === "public") {
        save((s) => s.follows.push([viewer, userId]));
        return reply<FollowState>("following");
      }
      save((s) => s.requests.push({ id: Math.max(0, ...s.requests.map((r) => r.id)) + 1, from: viewer, to: userId, created_at: new Date().toISOString() }));
      return reply<FollowState>("requested");
    },
    cancelRequest(userId) {
      const viewer = me();
      if (!requested(viewer, userId)) return fail(404, "Follow request not found");
      save((s) => (s.requests = s.requests.filter((r) => !(r.from === viewer && r.to === userId))));
      return reply(undefined);
    },
    requests: () =>
      reply(
        state()
          .requests.filter((r) => r.to === me())
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((r) => ({ id: r.id, user_id: r.from, username: username(r.from), fullname: fullname(r.from), created_at: r.created_at })),
      ),
    approveRequest(requestId) {
      const r = state().requests.find((x) => x.id === requestId && x.to === me());
      if (!r) return fail(404, "Follow request not found");
      save((s) => {
        s.requests = s.requests.filter((x) => x.id !== requestId);
        if (!s.follows.some(([a, b]) => a === r.from && b === r.to)) s.follows.push([r.from, r.to]);
      });
      return reply(undefined);
    },
    declineRequest(requestId) {
      if (!state().requests.some((x) => x.id === requestId && x.to === me())) return fail(404, "Follow request not found");
      save((s) => (s.requests = s.requests.filter((x) => x.id !== requestId)));
      return reply(undefined);
    },
    unfollow(userId) {
      const viewer = me();
      if (!follows(viewer, userId)) return fail(404, "Following not found");
      save((s) => (s.follows = s.follows.filter(([a, b]) => !(a === viewer && b === userId))));
      return reply(undefined);
    },
    followers(userId) {
      return listGate(userId) ?? reply(state().follows.filter(([, b]) => b === userId).map(([a]) => followUser(a)));
    },
    following(userId) {
      return listGate(userId) ?? reply(state().follows.filter(([a]) => a === userId).map(([, b]) => followUser(b)));
    },
  },
};
