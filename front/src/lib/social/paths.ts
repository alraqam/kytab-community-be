/**
 * Links from the feed, notifications and profiles to pages other phases
 * build (club, thread, event, poll, book). Kept in one place so the slugs can
 * be adjusted when those routes land.
 */
import { env } from "@/lib/env";

export const paths = {
  club: (clubId: number) => `/davra/${clubId}`,
  /** K-Progress modal on the club page (phase 3). */
  clubProgress: (clubId: number) => `/davra/${clubId}?qayergacha=1`,
  discussions: (clubId: number) => `/davra/${clubId}/muhokamalar`,
  thread: (clubId: number, threadId: number) => `/davra/${clubId}/muhokamalar/${threadId}`,
  event: (clubId: number, eventId: number) => `/davra/${clubId}/uchrashuvlar/${eventId}`,
  poll: (clubId: number, pollId: number) => `/davra/${clubId}/sorovnoma/${pollId}`,
  book: (workId: number) => `/kitoblar/${workId}`,
  review: (workId: number, reviewId: number) => `/kitoblar/${workId}#fikr-${reviewId}`,
  newClub: "/davra/yangi",
  notifications: "/bildirishnomalar",
  notificationSettings: "/sozlamalar/bildirishnomalar",
  settings: "/sozlamalar",
  /**
   * Profile link. Usernames read better, but the backend cannot look users up
   * by username yet, so with the real API other people are linked by id.
   * [pending backend]
   */
  profile(user: { id?: number | null; username?: string | null }, isSelf = false) {
    if (user.username && (env.useMocks || isSelf || user.id == null)) return `/profil/${user.username}`;
    return `/profil/${user.id ?? ""}`;
  },
  followers: (handle: string) => `/profil/${handle}/kuzatuvchilar`,
  following: (handle: string) => `/profil/${handle}/kuzatilayotganlar`,
};
