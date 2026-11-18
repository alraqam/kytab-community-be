/**
 * Mock account settings (Phase 8). State lives in localStorage under
 * `kd.mock.account.v1`. 2FA setup accepts the code 123456.
 */
import type { AccountApi } from "@/lib/api/contract-account";
import type { GetBlocked, GetProfile, GetSession } from "@/lib/api/types";
import { MOCK_2FA_CODE, mockAccounts, mockConsents, type MockAccount } from "./accounts";
import { createStore, fail, reply } from "./respond";
import { mockDropFollowsBetween } from "./social";

/** The mock adapter's token always carries session 1 ("this device"). */
const CURRENT_SESSION = 1;
const MOCK_SECRET = "JBSWY3DPEHPK3PXPKYTB";

interface AccountState {
  profiles: Record<number, Partial<GetProfile>>;
  sessions: Record<number, GetSession[]>;
  blocks: GetBlocked[];
  nextId: number;
}

const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

function seedSessions(a: MockAccount): GetSession[] {
  const row = (id: number, device_label: string, ip_address: string, minutesAgo: number): GetSession => ({
    id,
    user_id: a.id,
    username: a.username,
    device_label,
    ip_address,
    last_active_at: iso(minutesAgo),
    expires_at: inDays(30 - Math.floor(minutesAgo / 1440)),
  });
  return [
    row(
      CURRENT_SESSION,
      typeof navigator === "undefined" ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0" : navigator.userAgent,
      "95.214.10.21",
      0,
    ),
    row(2, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1", "213.230.88.14", 140),
    row(3, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36 Edg/130.0", "84.54.71.3", 60 * 24 * 6),
  ];
}

const store = createStore<AccountState>("kd.mock.account.v1", () => ({
  profiles: {},
  sessions: {},
  blocks: [{ id: 1, blocker_id: 1, blocker_username: "malika", blocked_id: 77, blocked_username: "shovqinchi" }],
  nextId: 100,
}));

/** Applies saved settings to a profile built by the mock adapter. */
export function applyProfilePatch(profile: GetProfile): GetProfile {
  const patch = store.get().profiles[profile.user_id];
  return patch ? { ...profile, ...patch } : profile;
}

function me(): MockAccount | null {
  const id = mockAccounts.currentId;
  return id ? (mockAccounts.byId(id) ?? null) : null;
}

const unauthorized = () => fail(401, "Not authenticated");

function sessionsOf(a: MockAccount): GetSession[] {
  return store.mutate((s) => (s.sessions[a.id] ??= seedSessions(a)));
}

/** Shrinks an image to a 256px JPEG data URL, small enough for localStorage. */
async function toAvatarDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export const mockAccountApi: AccountApi = {
  updateInfo({ username, email }) {
    const a = me();
    if (!a) return unauthorized();
    const others = mockAccounts.all().filter((x) => x.id !== a.id);
    if (username !== a.username) {
      if (a.usernameChangedAt && Date.now() - Date.parse(a.usernameChangedAt) < 30 * 86_400_000) {
        return fail(409, "Username can only be changed once every 30 days");
      }
      if (others.some((x) => x.username.toLowerCase() === username.toLowerCase())) return fail(409, "Username already exists");
    }
    if (others.some((x) => x.email.toLowerCase() === email.toLowerCase())) return fail(409, "Email already exists");
    mockAccounts.update(a.id, {
      username,
      email,
      usernameChangedAt: username !== a.username ? new Date().toISOString() : a.usernameChangedAt,
    });
    return reply(undefined);
  },
  changePassword({ old_password, new_password }) {
    const a = me();
    if (!a) return unauthorized();
    if (a.password !== null && a.password !== old_password) return fail(401, "Invalid username or password");
    if (old_password === new_password) return fail(409, "New password must differ from the old password");
    mockAccounts.update(a.id, { password: new_password });
    return reply(undefined);
  },
  deleteAccount() {
    const a = me();
    if (!a) return unauthorized();
    mockAccounts.update(a.id, { deletedAt: new Date().toISOString() });
    store.mutate((s) => {
      delete s.sessions[a.id];
    });
    mockAccounts.signOut();
    return reply(undefined);
  },

  updateProfile(userId, body) {
    const a = me();
    if (!a || a.id !== userId) return unauthorized();
    store.mutate((s) => {
      s.profiles[a.id] = { ...s.profiles[a.id], ...body };
    });
    return reply(undefined);
  },
  updateVisibility(userId, visibility) {
    const a = me();
    if (!a || a.id !== userId) return unauthorized();
    store.mutate((s) => {
      s.profiles[a.id] = { ...s.profiles[a.id], visibility };
    });
    return reply(undefined);
  },
  async uploadAvatar(userId, file) {
    const a = me();
    if (!a || a.id !== userId) return unauthorized();
    let avatar: string;
    try {
      avatar = await toAvatarDataUrl(file);
    } catch {
      return fail(400, "Invalid image");
    }
    store.mutate((s) => {
      s.profiles[a.id] = { ...s.profiles[a.id], avatar };
    });
    return reply(undefined);
  },

  sessions() {
    const a = me();
    return a ? reply(sessionsOf(a)) : unauthorized();
  },
  currentSessionId: () => CURRENT_SESSION,
  revokeSession(sessionId) {
    const a = me();
    if (!a) return unauthorized();
    if (!sessionsOf(a).some((x) => x.id === sessionId)) return fail(404, "Session not found");
    store.mutate((s) => {
      s.sessions[a.id] = s.sessions[a.id].filter((x) => x.id !== sessionId);
    });
    if (sessionId === CURRENT_SESSION) mockAccounts.signOut();
    return reply(undefined);
  },

  twoFactorSetup() {
    const a = me();
    if (!a) return unauthorized();
    if (a.twoFactor) return fail(409, "Two-factor authentication is already enabled");
    const label = encodeURIComponent(`Kytab Davra:${a.email}`);
    return reply({
      secret: MOCK_SECRET,
      provisioning_uri: `otpauth://totp/${label}?secret=${MOCK_SECRET}&issuer=Kytab%20Davra`,
    });
  },
  twoFactorEnable(code) {
    const a = me();
    if (!a) return unauthorized();
    if (code.trim() !== MOCK_2FA_CODE) return fail(401, "Invalid two-factor code");
    mockAccounts.update(a.id, { twoFactor: true });
    const codes = ["ABCD-EFGH", "K7PQ-2M9X", "T4NR-8WLC", "Q2ZJ-6HVB", "M8YD-3KFS", "W5GE-9RTA", "P3LX-7CNU", "H6VB-4QZE"];
    return reply({ recovery_codes: codes });
  },
  twoFactorDisable(password) {
    const a = me();
    if (!a) return unauthorized();
    if (!a.twoFactor) return fail(400, "Two-factor authentication is not enabled");
    if (!password || (a.password !== null && a.password !== password)) return fail(401, "Invalid username or password");
    mockAccounts.update(a.id, { twoFactor: false });
    return reply(undefined);
  },

  blocked() {
    const a = me();
    return a ? reply(store.get().blocks.filter((b) => b.blocker_id === a.id)) : unauthorized();
  },
  block(userId) {
    const a = me();
    if (!a) return unauthorized();
    if (store.get().blocks.some((b) => b.blocker_id === a.id && b.blocked_id === userId)) return fail(409, "Already blocked");
    const target = mockAccounts.byId(userId);
    const row = store.mutate((s) => {
      const b: GetBlocked = {
        id: ++s.nextId,
        blocker_id: a.id,
        blocker_username: a.username,
        blocked_id: userId,
        blocked_username: target?.username ?? null,
      };
      s.blocks.push(b);
      return b;
    });
    mockDropFollowsBetween(a.id, userId);
    return reply(row);
  },
  unblock(blockId) {
    const a = me();
    if (!a) return unauthorized();
    const block = store.get().blocks.find((b) => b.id === blockId);
    if (!block) return fail(404, "Block not found");
    if (block.blocker_id !== a.id) return fail(403, "Permission denied");
    store.mutate((s) => {
      s.blocks = s.blocks.filter((b) => b.id !== blockId);
    });
    return reply(undefined);
  },

  exportData() {
    const a = me();
    if (!a) return unauthorized();
    const data = {
      exported_at: new Date().toISOString(),
      user: { id: a.id, username: a.username, email: a.email, created_at: a.createdAt },
      profile: store.get().profiles[a.id] ?? null,
      consents: mockConsents.forUser(a.id),
      library: [],
      reviews: [],
      progress: [],
      club_posts: [],
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    return new Promise((resolve) => setTimeout(() => resolve({ blob, filename: "kytab-davra-malumotlarim.json" }), 600));
  },
};
