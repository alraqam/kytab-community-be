/**
 * Phase 7 parts of the HTTP adapter: feed, notifications, notification
 * settings, profiles and follows. Gaps are marked [pending backend]: display
 * data the backend cannot give yet comes back empty (never another user's
 * mock data); settings it cannot store yet are kept by the mock store.
 */
import { mockApi } from "@/lib/mocks/adapter";
import type { Api } from "./contract";
import { ApiError, request } from "./http";
import type {
  AuthUser,
  FeedItem,
  FollowUser,
  GetFollow,
  GetMembership,
  GetMilestone,
  GetNotification,
  GetReadingSession,
  NotificationCategory,
  NotificationRowKey,
  NotificationSettings,
  PageResult,
} from "./types";
import { NOTIFICATION_ROW_CATEGORIES } from "./types/social";

/** backend identity/analytics GetUserAnalytics (fields the profile uses). */
interface GetUserAnalytics {
  user_id: number;
  reviews_written: number;
  current_year_books_read: number;
  current_year_goal_target: number | null;
  followers_count: number;
  following_count: number;
}

/** backend notifications GetNotificationPreference */
interface GetNotificationPreference {
  id: number;
  club_id: number | null;
  category: NotificationCategory;
  in_app_enabled: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
  digest_frequency: "none" | "daily" | "weekly";
  is_muted: boolean;
}

const me = () => request<AuthUser>("/auth/me");
const myFollowings = () => request<GetFollow[]>("/follow/followings");

/* ---------- notification settings ---------- */

const ROWS = Object.keys(NOTIFICATION_ROW_CATEGORIES) as NotificationRowKey[];
const ALL_CATEGORIES = [...new Set(ROWS.flatMap((r) => NOTIFICATION_ROW_CATEGORIES[r]))];

async function loadSettings(): Promise<NotificationSettings> {
  const [prefs, memberships, local] = await Promise.all([
    request<GetNotificationPreference[]>("/notifications/preferences/"),
    request<GetMembership[]>("/membership/"),
    // [pending backend] quiet hours, digest day/time and rows without a category.
    mockApi.notifications.settings(),
  ]);
  const global = (c: NotificationCategory) => prefs.find((p) => p.club_id === null && p.category === c);

  const channels = { ...local.channels };
  for (const row of ROWS) {
    const cat = NOTIFICATION_ROW_CATEGORIES[row][0];
    if (!cat) continue;
    const p = global(cat);
    // No preference row = backend default: in-app only.
    channels[row] = p ? { in_app: p.in_app_enabled, email: p.email_enabled, push: p.push_enabled } : { in_app: true, email: false, push: false };
  }

  const clubs = memberships.map((m) => {
    const own = prefs.filter((p) => p.club_id === m.club_id);
    const muted = own.length > 0 && own.every((p) => !p.in_app_enabled && !p.email_enabled && !p.push_enabled);
    const digest = own.some((p) => p.digest_frequency !== "none");
    return {
      club_id: m.club_id,
      club_name: m.club_name ?? "",
      role: m.role,
      member_count: null,
      mode: muted ? ("muted" as const) : digest ? ("digest" as const) : ("all" as const),
    };
  });
  const digestPref = prefs.find((p) => p.digest_frequency !== "none");

  return {
    muted_all: prefs.length > 0 && prefs.every((p) => p.is_muted),
    quiet_hours: local.quiet_hours,
    channels,
    clubs,
    digest: {
      ...local.digest,
      frequency: digestPref && digestPref.digest_frequency !== "none" ? digestPref.digest_frequency : local.digest.frequency,
    },
  };
}

async function saveSettings(next: NotificationSettings): Promise<NotificationSettings> {
  const prefs = await request<GetNotificationPreference[]>("/notifications/preferences/");
  const upsert = async (category: NotificationCategory, clubId: number | null, body: Omit<GetNotificationPreference, "id" | "club_id" | "category" | "is_muted">) => {
    const existing = prefs.find((p) => p.category === category && p.club_id === clubId);
    if (existing) {
      const same =
        existing.in_app_enabled === body.in_app_enabled &&
        existing.email_enabled === body.email_enabled &&
        existing.push_enabled === body.push_enabled &&
        existing.digest_frequency === body.digest_frequency;
      if (!same) await request(`/notifications/preferences/${existing.id}`, { method: "PUT", body });
    } else {
      await request("/notifications/preferences/", { method: "POST", body: { ...body, category, club_id: clubId } });
    }
  };

  const writes: Promise<unknown>[] = [];
  for (const row of ROWS) {
    const ch = next.channels[row];
    for (const category of NOTIFICATION_ROW_CATEGORIES[row]) {
      writes.push(upsert(category, null, { in_app_enabled: ch.in_app, email_enabled: ch.email, push_enabled: ch.push, digest_frequency: "none" }));
    }
  }
  for (const club of next.clubs) {
    const clubPrefs = prefs.filter((p) => p.club_id === club.club_id);
    if (club.mode === "all" && clubPrefs.length === 0) continue; // nothing to override
    for (const category of ALL_CATEGORIES) {
      const ch = next.channels[ROWS.find((r) => NOTIFICATION_ROW_CATEGORIES[r].includes(category))!];
      const off = club.mode === "muted";
      writes.push(
        upsert(category, club.club_id, {
          in_app_enabled: !off && ch.in_app,
          // Digest clubs: one email digest instead of single emails and pushes.
          email_enabled: club.mode === "all" && ch.email,
          push_enabled: club.mode === "all" && ch.push,
          digest_frequency: club.mode === "digest" ? next.digest.frequency : "none",
        }),
      );
    }
  }
  await Promise.all(writes);
  // mute_all only flips existing rows, so it runs after the upserts.
  await request(next.muted_all ? "/notifications/preferences/mute" : "/notifications/preferences/unmute", { method: "PUT" });
  // [pending backend] quiet hours, digest day/time and the rows with no category.
  await mockApi.notifications.saveSettings(next);
  return loadSettings();
}

/* ---------- follows ---------- */

async function toFollowUsers(rows: { id: number; username: string | null }[]): Promise<FollowUser[]> {
  const followed = new Set((await myFollowings()).map((f) => f.followed_id));
  return Promise.all(
    rows.map(async ({ id, username }) => {
      const profile = await request<{ fullname: string | null; bio: string | null }>(`/profile/${id}`).catch(() => null);
      return { user_id: id, username, fullname: profile?.fullname ?? null, bio: profile?.bio ?? null, follow_state: followed.has(id) ? "following" : "none" };
    }),
  );
}

/** Milestone the club is on by date (first one whose target date is today or later). */
function currentMilestone(milestones: GetMilestone[]): GetMilestone | null {
  const today = new Date().toISOString().slice(0, 10);
  const sorted = [...milestones].sort((a, b) => a.order_index - b.order_index);
  return sorted.find((m) => (m.target_date ?? "") >= today) ?? sorted.at(-1) ?? null;
}

export const realSocial: Pick<Api, "notifications" | "feed" | "social"> = {
  notifications: {
    list: () => request<GetNotification[]>("/notifications/"),
    unreadCount: () => request<number>("/notifications/unread-count"),
    markRead: (id) => request(`/notifications/${id}/read`, { method: "PUT" }),
    markAllRead: () => request("/notifications/read-all", { method: "PUT" }),
    settings: loadSettings,
    saveSettings,
  },

  feed: {
    home: (page) => request<PageResult<FeedItem>>("/feed/home", { query: { ...page } }),
    // [pending backend] no club activity feed yet; nothing is shown instead of mock data.
    clubActivity: async () => [],
    async summary() {
      const memberships = await request<GetMembership[]>("/membership/");
      const clubs = await Promise.all(
        memberships.map(async (m) => {
          const sessions = await request<GetReadingSession[]>(`/clubs/${m.club_id}/sessions/active`).catch(() => []);
          const session = sessions[0];
          const milestones = session
            ? await request<GetMilestone[]>(`/clubs/${m.club_id}/sessions/${session.id}/milestone/`).catch(() => [])
            : [];
          const current = currentMilestone(milestones);
          return {
            club_id: m.club_id,
            club_name: m.club_name ?? "",
            role: m.role,
            work_id: session?.work_id ?? null,
            work_title: session?.work_title ?? null,
            milestone_label: current?.label ?? null,
            // [pending backend] personal progress per club; schedule position is shown instead.
            progress: current && milestones.length ? Math.round(((current.order_index + 1) / milestones.length) * 100) : null,
          };
        }),
      );
      // [pending backend] "Hozir o'qiyapsiz" needs personal progress per club; unread counts need an endpoint.
      return { reading: [], clubs, new_posts: 0, new_polls: 0 };
    },
    async rsvp(clubId, eventId, status) {
      await request(`/clubs/${clubId}/events/${eventId}/rsvp/`, { method: "POST", body: { status } });
    },
  },

  social: {
    async resolveUser(handle) {
      const key = handle.trim().toLowerCase().replace(/^@/, "");
      if (/^\d+$/.test(key)) return Number(key);
      const user = await me();
      if (user.username.toLowerCase() === key) return user.id;
      // [pending backend] there is no lookup by username; profile links use ids for other people.
      throw new ApiError(404, "User not found");
    },
    async stats(userId) {
      const user = await me();
      const self = user.id === userId;
      const a = await request<GetUserAnalytics>(self ? "/analytics/users/me" : `/analytics/users/${userId}`);
      // [pending backend] other users' club count.
      const clubCount = self ? (await request<GetMembership[]>("/membership/")).length : null;
      return {
        club_count: clubCount,
        current_year_books_read: a.current_year_books_read,
        current_year_goal_target: a.current_year_goal_target,
        reviews_written: a.reviews_written,
        followers_count: a.followers_count,
        following_count: a.following_count,
      };
    },
    async overview(userId) {
      const user = await me();
      // [pending backend] reading, finished books and activity; other users' clubs.
      const clubs =
        user.id === userId
          ? (await request<GetMembership[]>("/membership/")).map((m) => ({ club_id: m.club_id, club_name: m.club_name ?? "", role: m.role }))
          : [];
      return { clubs, reading: [], finished: [], finished_total: 0, activity: [] };
    },
    // [pending backend] follow requests: the backend follows instantly today, so the state is never "requested".
    followState: async (userId) => ((await myFollowings()).some((f) => f.followed_id === userId) ? "following" : "none"),
    async follow(userId) {
      await request("/follow/", { method: "POST", body: { followed_id: userId } });
      return "following";
    },
    async cancelRequest() {
      throw new ApiError(501, "Follow requests are not available yet");
    },
    requests: async () => [],
    async approveRequest() {
      throw new ApiError(501, "Follow requests are not available yet");
    },
    async declineRequest() {
      throw new ApiError(501, "Follow requests are not available yet");
    },
    async unfollow(userId) {
      const follow = (await myFollowings()).find((f) => f.followed_id === userId);
      if (follow) await request("/follow/", { method: "DELETE", query: { follow_id: follow.id } });
    },
    async followers(userId) {
      const user = await me();
      if (user.id !== userId) return []; // [pending backend] other users' lists
      const rows = await request<GetFollow[]>("/follow/followers");
      return toFollowUsers(rows.map((f) => ({ id: f.follower_id, username: f.follower_username })));
    },
    async following(userId) {
      const user = await me();
      if (user.id !== userId) return []; // [pending backend] other users' lists
      const rows = await myFollowings();
      return toFollowUsers(rows.map((f) => ({ id: f.followed_id, username: f.followed_username })));
    },
  },
};
