/**
 * Mutable mock data, persisted in localStorage so actions (joining a club,
 * creating one, invite links) survive reloads. Starts from the seed.
 * Clear `kd.mock.db` (or all `kd.mock.*`) to reset.
 */
import type {
  GetClub,
  GetInvitation,
  GetJoinRequest,
  GetMembership,
  GetMilestone,
  GetNotification,
  GetReadingSession,
} from "@/lib/api/types";
import {
  seedClubExtras,
  seedClubs,
  seedMemberships,
  seedMilestones,
  seedNotifications,
  seedSessions,
  type SeedClubExtra,
} from "./seed";

import { addExtraSharedRows, EXTRA_MARKER } from "./club-room-extra";

const KEY = "kd.mock.db.v1";

export interface MockInviteRow {
  id: number;
  code: string;
  club_id: number;
  created_by_id: number;
  uses: number;
  max_uses: number | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface MockJoinRequest extends GetJoinRequest {
  answer: string | null;
}

export interface MockState {
  clubs: GetClub[];
  extras: Record<number, SeedClubExtra>;
  clubGenres: Record<number, number[]>;
  memberships: GetMembership[];
  joinRequests: MockJoinRequest[];
  sessions: GetReadingSession[];
  milestones: GetMilestone[];
  invites: MockInviteRow[];
  invitations: (GetInvitation & { token: string })[];
  notifications: GetNotification[];
  nextId: number;
}

const iso = (daysFromNow: number) => new Date(Date.now() + daysFromNow * 86_400_000).toISOString();

function seedState(): MockState {
  return {
    clubs: structuredClone(seedClubs),
    extras: structuredClone(seedClubExtras),
    clubGenres: {},
    memberships: [
      ...structuredClone(seedMemberships),
      // Malika also owns the secret club, so she can see it.
      { id: 8, club_id: 24, club_name: "Maxfiy davra", user_id: 1, username: "malika", role: "club_owner", created_at: iso(-30) },
    ],
    joinRequests: [],
    sessions: structuredClone(seedSessions),
    milestones: structuredClone(seedMilestones),
    invites: [
      // From the design (K-Settings / K-Invite).
      { id: 1, code: "8KQ2-MX4P", club_id: 2, created_by_id: 7, uses: 4, max_uses: 20, expires_at: iso(12), revoked_at: null, created_at: iso(-2) },
      { id: 2, code: "R7TD-2LWA", club_id: 1, created_by_id: 3, uses: 1, max_uses: 5, expires_at: iso(2), revoked_at: null, created_at: iso(-12) },
      { id: 3, code: "9PZE-QK31", club_id: 1, created_by_id: 2, uses: 11, max_uses: 20, expires_at: iso(-26), revoked_at: null, created_at: iso(-40) },
      { id: 4, code: "HX4M-07BC", club_id: 1, created_by_id: 1, uses: 0, max_uses: 10, expires_at: null, revoked_at: iso(-50), created_at: iso(-52) },
      { id: 5, code: "SEC1-RET0", club_id: 24, created_by_id: 1, uses: 2, max_uses: null, expires_at: iso(30), revoked_at: null, created_at: iso(-3) },
    ],
    invitations: [
      {
        id: 1,
        token: "mock-invite-1",
        club_id: 6,
        club_name: "English Classics Club",
        invited_by_id: 7,
        invited_by_username: "dilnoza",
        invited_user_id: 1,
        invited_user_username: "malika",
        status: "pending",
        expires_at: iso(6),
        created_at: iso(-1),
        updated_at: iso(-1),
      },
    ],
    notifications: structuredClone(seedNotifications),
    nextId: 5000,
  };
}

let cache: MockState | null = null;

/** Current mock state (loaded once per page). */
export function mockDb(): MockState {
  if (cache) return cache;
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as MockState) : seedState();
  } catch {
    cache = seedState();
  }
  // Extra club-room clubs (member / moderator / non-member); added once, also to older saved states.
  if (!cache.milestones.some((m) => m.id === EXTRA_MARKER)) {
    addExtraSharedRows(cache);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      /* storage unavailable or server render */
    }
  }
  return cache;
}

/** Applies a change and persists it. */
export function mutate<T>(fn: (db: MockState) => T): T {
  const db = mockDb();
  const result = fn(db);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage unavailable */
  }
  return result;
}

export function nextId(db: MockState): number {
  db.nextId += 1;
  return db.nextId;
}
