/**
 * Phase 7 parts of the HTTP adapter: feed, notifications, notification
 * settings, profiles and follows.
 */
import type { Api } from "./contract";
import { request } from "./http";
import type {
  AuthUser,
  ClubActivityItem,
  HomeSummary,
  Weekday,
  FeedItem,
  FollowUser,
  FollowRequest,
  FollowState,
  GetFollow,
  GetMembership,
  GetReview,
  GetShelf,
  GetShelfItem,
  GetWork,
  ProfileActivity,
  ProfileBook,
  ProfileReading,
  GetNotification,
  NotificationCategory,
  NotificationRowKey,
  NotificationSettings,
  PageResult,
} from "./types";
import { NOTIFICATION_ROW_CATEGORIES } from "./types/social";

/** backend notifications GetNotificationSchedule. */
interface NotificationSchedule {
  timezone: string;
  quiet_hours_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  digest_day: number;
  digest_time: string;
}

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
/** Used for the digest frequency until the user picks one. */
const DEFAULT_DIGEST_FREQUENCY = "weekly";

async function loadSettings(): Promise<NotificationSettings> {
  const [prefs, memberships, schedule] = await Promise.all([
    request<GetNotificationPreference[]>("/notifications/preferences/"),
    request<GetMembership[]>("/membership/"),
    request<NotificationSchedule>("/notifications/schedule/"),
  ]);
  const global = (c: NotificationCategory) => prefs.find((p) => p.club_id === null && p.category === c);

  const channels = {} as NotificationSettings["channels"];
  for (const row of ROWS) {
    const p = global(NOTIFICATION_ROW_CATEGORIES[row][0]);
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
    quiet_hours: { enabled: schedule.quiet_hours_enabled, start: schedule.quiet_start, end: schedule.quiet_end },
    channels,
    clubs,
    digest: {
      frequency: digestPref && digestPref.digest_frequency !== "none" ? digestPref.digest_frequency : DEFAULT_DIGEST_FREQUENCY,
      day: schedule.digest_day as Weekday,
      time: schedule.digest_time,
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
  await request("/notifications/schedule/", {
    method: "PUT",
    body: {
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      quiet_hours_enabled: next.quiet_hours.enabled,
      quiet_start: next.quiet_hours.start,
      quiet_end: next.quiet_hours.end,
      digest_day: next.digest.day,
      digest_time: next.digest.time,
    },
  });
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

/* ---------- profile data ---------- */

const PROFILE_FINISHED_SHOWN = 6;
const PROFILE_ACTIVITY_SHOWN = 10;

/** A person's clubs: all of mine, or another user's non-secret ones (403 if their profile is closed to me). */
const clubsOf = (userId: number, self: boolean) => request<GetMembership[]>(self ? "/membership/" : `/membership/user/${userId}`);

/** Items of a person's status shelves that I may see, by shelf name ("currently_reading", "read", ...). */
async function statusShelfItems(userId: number, self: boolean): Promise<Record<string, GetShelfItem[]>> {
  const shelves = await request<GetShelf[]>(self ? "/shelf/my" : `/shelf/user/${userId}`).catch(() => [] as GetShelf[]);
  const lists = await Promise.all(
    shelves
      .filter((s) => s.is_default)
      .map(async (s) => [s.name, await request<GetShelfItem[]>(self ? `/shelf/${s.id}/item/my` : `/shelf/${s.id}/item/user/${userId}`).catch(() => [])] as const),
  );
  return Object.fromEntries(lists);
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
    clubActivity: () => request<ClubActivityItem[]>("/feed/clubs"),
    summary: () => request<HomeSummary>("/feed/summary"),
    async rsvp(clubId, eventId, status) {
      await request(`/clubs/${clubId}/events/${eventId}/rsvp/`, { method: "POST", body: { status } });
    },
  },

  social: {
    async resolveUser(handle) {
      const key = handle.trim().toLowerCase().replace(/^@/, "");
      if (/^\d+$/.test(key)) return Number(key);
      const found = await request<{ user_id: number }>(`/profile/username/${encodeURIComponent(key)}`);
      return found.user_id;
    },
    async stats(userId) {
      const user = await me();
      const self = user.id === userId;
      const a = await request<GetUserAnalytics>(self ? "/analytics/users/me" : `/analytics/users/${userId}`);
      const clubCount = (await clubsOf(userId, self).catch(() => null))?.length ?? null;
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
      const self = (await me()).id === userId;
      const [memberships, shelfItems, reviews] = await Promise.all([
        clubsOf(userId, self),
        statusShelfItems(userId, self),
        request<GetReview[]>(self ? "/reviews/my" : `/reviews/user/${userId}`).catch(() => [] as GetReview[]),
      ]);
      const clubs = memberships.map((m) => ({ club_id: m.club_id, club_name: m.club_name ?? "", role: m.role }));
      const newestFirst = (a: GetShelfItem, b: GetShelfItem) => b.created_at.localeCompare(a.created_at);
      const readingItems = [...(shelfItems.currently_reading ?? [])].sort(newestFirst);
      const finishedItems = [...(shelfItems.read ?? [])].sort(newestFirst);
      const shown = [...readingItems, ...finishedItems.slice(0, PROFILE_FINISHED_SHOWN)];
      const authors = new Map(
        await Promise.all(
          shown.map(async (item) => {
            const work = await request<GetWork>(`/works/${item.work_id}`, { auth: false }).catch(() => null);
            return [item.work_id, work?.authors[0]?.name ?? null] as const;
          }),
        ),
      );
      const book = (item: GetShelfItem): ProfileBook => ({ work_id: item.work_id, work_title: item.work_title ?? "", author: authors.get(item.work_id) ?? null });
      const reading = readingItems.map<ProfileReading>((item) => ({ ...book(item), club_id: null, club_name: null, milestone_label: null, progress: null }));
      const activity: ProfileActivity[] = [
        ...memberships.map<ProfileActivity>((m) => ({ id: `j${m.id}`, kind: "joined", created_at: m.created_at, club_id: m.club_id, club_name: m.club_name ?? "" })),
        ...finishedItems.map<ProfileActivity>((item) => ({ id: `f${item.id}`, kind: "finished", created_at: item.created_at, work_id: item.work_id, work_title: item.work_title ?? "", rating: null })),
      ]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, PROFILE_ACTIVITY_SHOWN);
      return {
        clubs,
        reading,
        finished: finishedItems.slice(0, PROFILE_FINISHED_SHOWN).map(book),
        finished_total: finishedItems.length,
        activity,
        reviews: reviews.map((r) => ({ ...r, likes_count: r.likes_count ?? 0, liked_by_me: r.liked_by_me ?? false, comments_count: r.comments_count ?? 0 })),
      };
    },
    followState: async (userId) => (await request<{ state: FollowState }>(`/follow/status/${userId}`)).state,
    async follow(userId) {
      const result = await request<{ state: FollowState }>("/follow/", { method: "POST", body: { followed_id: userId } });
      return result.state;
    },
    async cancelRequest(userId) {
      await request(`/follow/request/${userId}`, { method: "DELETE" });
    },
    async requests() {
      const rows = await request<{ id: number; requester_id: number; requester_username: string | null; requester_fullname: string | null; created_at: string }[]>(
        "/follow/requests",
      );
      return rows.map<FollowRequest>((r) => ({ id: r.id, user_id: r.requester_id, username: r.requester_username, fullname: r.requester_fullname, created_at: r.created_at }));
    },
    async approveRequest(requestId) {
      await request(`/follow/requests/${requestId}/approve`, { method: "PUT" });
    },
    async declineRequest(requestId) {
      await request(`/follow/requests/${requestId}/decline`, { method: "PUT" });
    },
    async unfollow(userId) {
      const follow = (await myFollowings()).find((f) => f.followed_id === userId);
      if (follow) await request("/follow/", { method: "DELETE", query: { follow_id: follow.id } });
    },
    async followers(userId) {
      const self = (await me()).id === userId;
      const rows = await request<GetFollow[]>(self ? "/follow/followers" : `/follow/user/${userId}/followers`);
      return toFollowUsers(rows.map((f) => ({ id: f.follower_id, username: f.follower_username })));
    },
    async following(userId) {
      const self = (await me()).id === userId;
      const rows = self ? await myFollowings() : await request<GetFollow[]>(`/follow/user/${userId}/followings`);
      return toFollowUsers(rows.map((f) => ({ id: f.followed_id, username: f.followed_username })));
    },
  },
};
