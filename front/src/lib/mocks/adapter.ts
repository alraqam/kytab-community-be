import type { Api } from "@/lib/api/contract";
import { ApiError } from "@/lib/api/http";
import type {
  AuthUser,
  ClubCard,
  ClubDiscoveryParams,
  ClubDiscoveryResult,
  ClubRelation,
  GetClub,
  GetEdition,
  GetMembership,
  GetMilestone,
  GetPollResult,
  GetProfile,
  GetReadingSession,
  InviteLanding,
  InviteLink,
  InviteLinkStatus,
  LoginResult,
  PostOrPartial,
  Token,
} from "@/lib/api/types";
import { languageCodes } from "@/lib/clubs/labels";
import {
  mockAccounts,
  mockConsents,
  mockDocuments,
  mockLinks,
  MOCK_2FA_CODE,
  MOCK_RECOVERY_CODE,
  type MockAccount,
} from "./accounts";
import { mockDb, mutate, nextId, type MockInviteRow, type MockState } from "./db";
import {
  seedCandidates,
  seedEvents,
  seedFeed,
  seedFinishedMilestoneIndex,
  seedGenres,
  seedMilestones,
  seedPageCounts,
  seedPolls,
  seedPosts,
  seedProfile,
  seedThreads,
  seedUsers,
  seedVotes,
  seedWorks,
} from "./seed";

/** Simulated network latency so loading states are visible. */
const LATENCY_MS = 180;

function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS));
}

function fail(status: number, detail: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new ApiError(status, detail)), LATENCY_MS));
}

const TOKEN: Token = { access_token: "mock", refresh_token: "mock", session_id: 1, token_type: "Bearer" };

function toAuthUser(a: MockAccount): AuthUser {
  return {
    id: a.id,
    email: a.email,
    username: a.username,
    role: "user",
    is_active: true,
    is_verified: a.verified,
    is_2fa_enabled: a.twoFactor,
    created_at: a.createdAt,
  };
}

function toProfile(a: MockAccount): GetProfile {
  if (seedUsers.some((u) => u.id === a.id)) return seedProfile(a.id);
  return {
    user_id: a.id,
    username: a.username,
    fullname: a.fullname,
    bio: null,
    avatar: null,
    favorite_genres: null,
    links: null,
    visibility: "public",
    created_at: a.createdAt,
  };
}

/** The signed-in account, or a 401 like the real API. */
function current(): MockAccount | null {
  const id = mockAccounts.currentId;
  return id ? (mockAccounts.byId(id) ?? null) : null;
}

const currentUserId = () => mockAccounts.currentId ?? 0;

/** In mocks the current user can open milestone threads up to the one they are reading. */
function milestoneUnlocked(milestoneId: number | null): boolean {
  if (milestoneId == null) return true;
  const m = seedMilestones.find((x) => x.id === milestoneId);
  return !!m && m.order_index <= seedFinishedMilestoneIndex + 1;
}

/** Mock adapter. See mocks/accounts.ts for the logins it accepts. */
export const mockApi: Api = {
  auth: {
    login({ username, password }) {
      const account = mockAccounts.find(username);
      if (!account || !password || (account.password !== null && account.password !== password)) {
        return fail(401, "Invalid username or password");
      }
      if (!account.verified) return fail(403, "Please verify your email before logging in");
      if (account.twoFactor) {
        return reply<LoginResult>({ two_factor_required: true, pre_auth_token: `mock-preauth-${account.id}` });
      }
      mockAccounts.signIn(account.id);
      return reply<LoginResult>(TOKEN);
    },
    verifyTwoFactor({ pre_auth_token, code }) {
      const id = Number(pre_auth_token.replace("mock-preauth-", ""));
      if (!mockAccounts.byId(id)) return fail(401, "Invalid token");
      const normalized = code.trim().toUpperCase();
      if (normalized !== MOCK_2FA_CODE && normalized !== MOCK_RECOVERY_CODE) return fail(401, "Invalid two-factor code");
      mockAccounts.signIn(id);
      return reply(TOKEN);
    },
    oauth() {
      // Pretend the provider returned Malika's verified Google account.
      mockAccounts.signIn(1);
      return reply<LoginResult>(TOKEN);
    },
    register({ username, email, password, fullname }) {
      if (mockAccounts.find(username)) return fail(409, "Username already exists");
      if (mockAccounts.find(email)) return fail(409, "Email already exists");
      mockAccounts.create({ username: username.toLowerCase(), email, password, fullname });
      return reply(undefined);
    },
    logout() {
      mockAccounts.signOut();
      return reply(undefined);
    },
    me() {
      const a = current();
      return a ? reply(toAuthUser(a)) : fail(401, "Not authenticated");
    },
    verifyEmail(token) {
      if (token === "expired") return fail(400, "Verification link expired");
      const id = mockLinks.parse(token, "verify");
      if (id === null || !mockAccounts.byId(id)) return fail(400, "Invalid verification token");
      mockAccounts.update(id, { verified: true });
      return reply(undefined);
    },
    forgotPassword: () => reply(undefined),
    resetPassword({ token, new_password }) {
      const id = mockLinks.parse(token, "reset");
      if (id === null || !mockAccounts.byId(id)) return fail(401, "Invalid token");
      mockAccounts.update(id, { password: new_password });
      return reply(undefined);
    },
  },

  legal: {
    currentDocuments: (type) => reply(mockDocuments.filter((d) => d.is_current && (!type || d.document_type === type))),
    myConsents() {
      const a = current();
      return a ? reply(mockConsents.forUser(a.id)) : fail(401, "Not authenticated");
    },
    consent(documentId) {
      const a = current();
      if (!a) return fail(401, "Not authenticated");
      return reply(mockConsents.add(a.id, a.username, documentId));
    },
  },

  profile: {
    mine() {
      const a = current();
      return a ? reply(toProfile(a)) : fail(401, "Not authenticated");
    },
    get(userId) {
      const a = mockAccounts.byId(userId);
      return a ? reply(toProfile(a)) : fail(404, "Profile not found");
    },
  },

  clubs: {
    listPublic: () => reply(mockDb().clubs.filter((c) => c.club_type !== "secret" && !c.is_archived)),
    preview(clubId) {
      const club = visibleClub(clubId);
      if (!club) return fail(404, "Club not found");
      const sessions = mockDb().sessions.filter((s) => s.club_id === clubId && s.status === "active");
      return reply({
        id: club.id,
        name: club.name,
        description: club.description,
        club_type: club.club_type,
        member_count: club.member_count,
        current_books: sessions.map((s) => ({ session_id: s.id, work_id: s.work_id, title: s.work_title, deadline: s.deadline })),
      });
    },
    discover(params) {
      return reply(discover(params));
    },
    get(clubId) {
      const club = visibleClub(clubId);
      return club ? reply(toCard(club)) : fail(404, "Club not found");
    },
    create({ name, description }) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
      const club = mutate((db) => {
        const id = nextId(db);
        const row: GetClub = {
          id,
          name,
          description,
          club_type: "public",
          cover: null,
          language: null,
          owner_id: me.id,
          owner_username: me.username,
          genres: [],
          is_archived: false,
          member_cap: 200,
          member_count: 1,
          created_at: new Date().toISOString(),
        };
        db.clubs.push(row);
        db.extras[id] = { languages: [], workId: null, activeThisWeek: false, activity: 0, tone: 1, joinQuestion: null };
        db.memberships.push(membershipRow(db, id, me.id, me.username, "club_owner"));
        return row;
      });
      return reply(club);
    },
    update(clubId, body) {
      const club = mockDb().clubs.find((c) => c.id === clubId);
      if (!club) return fail(404, "Club not found");
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can update the club");
      mutate((db) => {
        const row = db.clubs.find((c) => c.id === clubId)!;
        if (body.name != null) row.name = body.name;
        if (body.description !== undefined) row.description = body.description ?? null;
        if (body.club_type != null) row.club_type = body.club_type;
        if (body.member_cap != null) row.member_cap = body.member_cap;
        if (body.language != null) {
          row.language = body.language;
          db.extras[clubId].languages = languageCodes(body.language);
        }
      });
      return reply(undefined);
    },
    async uploadCover(clubId, file) {
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can update the club");
      // Data URLs survive reloads; skip very large files to stay under the storage quota.
      if (file.size > 1_500_000) return fail(400, "Rasm hajmi 1,5 MB dan oshmasin (sinov rejimi)");
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      mutate((db) => {
        db.clubs.find((c) => c.id === clubId)!.cover = url;
      });
      return reply(undefined);
    },
    setGenres(clubId, genreIds) {
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can update the club");
      mutate((db) => {
        db.clubs.find((c) => c.id === clubId)!.genres = seedGenres.filter((g) => genreIds.includes(g.id));
      });
      return reply(undefined);
    },
    setCoverTone(clubId, tone) {
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can update the club");
      mutate((db) => {
        if (db.extras[clubId]) db.extras[clubId].tone = tone;
      });
      return reply(undefined);
    },
    join(clubId) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
      const club = visibleClub(clubId);
      if (!club) return fail(404, "Club not found");
      if (club.club_type !== "public") return fail(403, "Can not join this club");
      if (isMember(clubId, me.id)) return fail(409, "Already a member");
      if (club.member_count >= club.member_cap) return fail(409, "Club member cap reached");
      return reply(addMember(clubId, me.id, me.username));
    },
    requestJoin(clubId, answer) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
      const club = visibleClub(clubId);
      if (!club) return fail(404, "Club not found");
      if (isMember(clubId, me.id)) return fail(409, "Already a member");
      const existing = mockDb().joinRequests.find((r) => r.club_id === clubId && r.user_id === me.id && r.status === "pending");
      if (existing) return fail(409, "Join request already sent");
      return reply(addJoinRequest(clubId, me.id, me.username, answer ?? null));
    },
    relation(clubId) {
      const me = current();
      if (!me) return reply<ClubRelation>("none");
      if (isMember(clubId, me.id)) return reply<ClubRelation>("member");
      const pending = mockDb().joinRequests.some((r) => r.club_id === clubId && r.user_id === me.id && r.status === "pending");
      return reply<ClubRelation>(pending ? "pending" : "none");
    },
    joinSettings(clubId) {
      return reply({ club_id: clubId, join_question: mockDb().extras[clubId]?.joinQuestion ?? null });
    },
    myMemberships: () => reply(mockDb().memberships.filter((m) => m.user_id === currentUserId())),
    members: (clubId) => reply(mockDb().memberships.filter((m) => m.club_id === clubId)),
  },

  invites: {
    list(clubId) {
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can see invite links");
      return reply(mockDb().invites.filter((i) => i.club_id === clubId).map(toInviteLink).reverse());
    },
    create(clubId, { expires_in_days, max_uses }) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
      if (!isMember(clubId, me.id)) return fail(403, "Only members can create invite links");
      const row = mutate((db) => {
        const r: MockInviteRow = {
          id: nextId(db),
          code: randomCode(),
          club_id: clubId,
          created_by_id: me.id,
          uses: 0,
          max_uses,
          expires_at: expires_in_days ? new Date(Date.now() + expires_in_days * 86_400_000).toISOString() : null,
          revoked_at: null,
          created_at: new Date().toISOString(),
        };
        db.invites.push(r);
        return r;
      });
      return reply(toInviteLink(row));
    },
    revoke(clubId, linkId) {
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can revoke links");
      mutate((db) => {
        const r = db.invites.find((i) => i.id === linkId && i.club_id === clubId);
        if (r && !r.revoked_at) r.revoked_at = new Date().toISOString();
      });
      return reply(undefined);
    },
    resolve(code) {
      const row = findInvite(code);
      if (!row) return fail(404, "Invite link not found");
      const club = mockDb().clubs.find((c) => c.id === row.club_id);
      if (!club || club.is_archived) return fail(404, "Club not found");
      const session = mockDb().sessions.find((s) => s.club_id === club.id && s.status === "active");
      const stages = session ? mockDb().milestones.filter((m) => m.session_id === session.id) : [];
      const memberNames = mockDb()
        .memberships.filter((m) => m.club_id === club.id)
        .slice(0, 3)
        .map((m) => mockAccounts.byId(m.user_id)?.fullname ?? m.username ?? "?");
      return reply<InviteLanding>({
        link: toInviteLink(row),
        club: toCard(club),
        join_question: mockDb().extras[club.id]?.joinQuestion ?? null,
        progress: stages.length ? { current: Math.min(2, stages.length), total: stages.length } : null,
        member_names: memberNames,
      });
    },
    use(code, answer) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
      const row = findInvite(code);
      if (!row) return fail(404, "Invite link not found");
      const status = inviteStatus(row);
      if (status !== "active") return fail(410, `Invite link ${status}`);
      const club = mockDb().clubs.find((c) => c.id === row.club_id)!;
      if (isMember(club.id, me.id)) return reply<ClubRelation>("member");
      mutate((db) => {
        db.invites.find((i) => i.id === row.id)!.uses += 1;
      });
      if (club.club_type === "private") {
        addJoinRequest(club.id, me.id, me.username, answer ?? null);
        return reply<ClubRelation>("pending");
      }
      addMember(club.id, me.id, me.username);
      return reply<ClubRelation>("member");
    },
  },

  invitations: {
    byToken(token) {
      const inv = mockDb().invitations.find((i) => i.token === token);
      if (!inv) return fail(401, "Invalid invitation token");
      const { token: _t, ...rest } = inv;
      void _t;
      return reply(rest);
    },
    accept(invitationId) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
      const inv = mockDb().invitations.find((i) => i.id === invitationId);
      if (!inv) return fail(404, "Invitation not found");
      if (inv.invited_user_id !== me.id) return fail(403, "This invitation is for another user");
      if (inv.status !== "pending") return fail(409, `Invitation ${inv.status}`);
      mutate((db) => {
        db.invitations.find((i) => i.id === invitationId)!.status = "accepted";
      });
      if (!isMember(inv.club_id, me.id)) addMember(inv.club_id, me.id, me.username);
      return reply(undefined);
    },
    decline(invitationId) {
      mutate((db) => {
        const inv = db.invitations.find((i) => i.id === invitationId);
        if (inv && inv.status === "pending") inv.status = "declined";
      });
      return reply(undefined);
    },
  },

  genres: {
    list: () => reply(seedGenres),
  },

  sessions: {
    active: (clubId) => reply(mockDb().sessions.find((s) => s.club_id === clubId && s.status === "active") ?? null),
    milestones: (_clubId, sessionId) =>
      reply(mockDb().milestones.filter((m) => m.session_id === sessionId).sort((x, y) => x.order_index - y.order_index)),
    create(clubId, { work_id, deadline }) {
      const me = current();
      if (!me) return fail(401, "Not authenticated");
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
          status: "active",
          created_by_id: me.id,
          created_by_username: me.username,
          completed_at: null,
          created_at: new Date().toISOString(),
        };
        db.sessions.push(s);
        db.extras[clubId].workId = work_id;
        return s;
      });
      return reply(session);
    },
    createMilestone(clubId, sessionId, body) {
      if (!isManager(clubId)) return fail(403, "Only the owner or moderators can edit the schedule");
      const m = mutate((db) => {
        const now = new Date().toISOString();
        const row: GetMilestone = { id: nextId(db), session_id: sessionId, ...body, created_at: now, updated_at: now };
        db.milestones.push(row);
        return row;
      });
      return reply(m);
    },
  },

  threads: {
    general: (clubId) => reply(clubId === 1 ? seedThreads.filter((t) => t.is_general) : []),
    forMilestone: (_clubId, _sessionId, milestoneId) => reply(seedThreads.filter((t) => t.milestone_id === milestoneId)),
    posts(thread) {
      const unlocked = milestoneUnlocked(thread.milestone_id);
      const posts: PostOrPartial[] = seedPosts
        .filter((p) => p.thread_id === thread.id)
        .map((p) => {
          if (unlocked) return p;
          const { body: _body, ...partial } = p;
          void _body;
          return partial;
        });
      return reply(posts);
    },
  },

  activities: {
    futureEvents: (clubId) => reply(seedEvents.filter((e) => e.club_id === clubId)),
    activePoll: (clubId) => reply(seedPolls.find((p) => p.club_id === clubId && p.status === "active") ?? null),
    pollResults(_clubId, pollId) {
      const results: GetPollResult[] = seedCandidates
        .filter((c) => c.poll_id === pollId)
        .map((c) => ({
          candidate_id: c.id,
          work_id: c.work_id,
          work_title: c.work_title,
          vote_count: seedVotes.filter((v) => v.candidate_id === c.id).length,
        }));
      return reply(results);
    },
  },

  works: {
    list: () => reply(seedWorks),
    search(q) {
      const term = q.trim().toLowerCase();
      if (!term) return reply(seedWorks.slice(0, 8));
      return reply(
        seedWorks.filter(
          (w) => w.canonical_title.toLowerCase().includes(term) || w.authors.some((au) => au.name.toLowerCase().includes(term)),
        ),
      );
    },
    get: (workId) => {
      const w = seedWorks.find((x) => x.id === workId);
      return w ? reply(w) : fail(404, "Work not found");
    },
    editions(workId) {
      const w = seedWorks.find((x) => x.id === workId);
      if (!w) return fail(404, "Work not found");
      return reply<GetEdition[]>([
        {
          id: workId,
          work_id: workId,
          work_title: w.canonical_title,
          title: w.canonical_title,
          language: w.primary_language ?? "uz",
          publisher: null,
          published_year: null,
          pages_count: seedPageCounts[workId] ?? 300,
          isbn: null,
          cover_url: null,
          google_books_id: "",
          open_library_id: "",
          is_primary: true,
          created_at: w.created_at,
          updated_at: w.updated_at,
        },
      ]);
    },
  },

  notifications: {
    list: () =>
      reply(
        mockDb()
          .notifications.filter((n) => n.user_id === currentUserId())
          .sort((x, y) => y.created_at.localeCompare(x.created_at)),
      ),
    unreadCount: () => reply(mockDb().notifications.filter((n) => n.user_id === currentUserId() && !n.is_read).length),
    markRead(id) {
      mutate((db) => {
        const n = db.notifications.find((x) => x.id === id);
        if (n) n.is_read = true;
      });
      return reply(undefined);
    },
    markAllRead() {
      mutate((db) => db.notifications.filter((n) => n.user_id === currentUserId()).forEach((n) => (n.is_read = true)));
      return reply(undefined);
    },
  },

  feed: {
    home({ page = 1, size = 20 } = {}) {
      const start = (page - 1) * size;
      const items = seedFeed.slice(start, start + size);
      const totalPages = Math.ceil(seedFeed.length / size);
      return reply({ items, page, size, total_items: seedFeed.length, total_pages: totalPages, has_next_page: page < totalPages });
    },
  },
};

/* ---------- helpers ---------- */

function isMember(clubId: number, userId: number): boolean {
  return mockDb().memberships.some((m) => m.club_id === clubId && m.user_id === userId);
}

function isManager(clubId: number): boolean {
  const id = currentUserId();
  return mockDb().memberships.some((m) => m.club_id === clubId && m.user_id === id && m.role !== "member");
}

/** The club if it exists, is not archived, and (when secret) the user is in it. */
function visibleClub(clubId: number): GetClub | null {
  const club = mockDb().clubs.find((c) => c.id === clubId);
  if (!club || club.is_archived) return null;
  if (club.club_type === "secret" && !isMember(clubId, currentUserId())) return null;
  return club;
}

function membershipRow(db: MockState, clubId: number, userId: number, username: string, role: GetMembership["role"]): GetMembership {
  return {
    id: nextId(db),
    club_id: clubId,
    club_name: db.clubs.find((c) => c.id === clubId)?.name ?? null,
    user_id: userId,
    username,
    role,
    created_at: new Date().toISOString(),
  };
}

function addMember(clubId: number, userId: number, username: string): GetMembership {
  return mutate((db) => {
    const row = membershipRow(db, clubId, userId, username, "member");
    db.memberships.push(row);
    const club = db.clubs.find((c) => c.id === clubId);
    if (club) club.member_count += 1;
    db.joinRequests.forEach((r) => {
      if (r.club_id === clubId && r.user_id === userId && r.status === "pending") r.status = "accepted";
    });
    return row;
  });
}

function addJoinRequest(clubId: number, userId: number, username: string, answer: string | null) {
  return mutate((db) => {
    const now = new Date().toISOString();
    const row = {
      id: nextId(db),
      club_id: clubId,
      club_name: db.clubs.find((c) => c.id === clubId)?.name ?? null,
      user_id: userId,
      username,
      status: "pending" as const,
      expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      created_at: now,
      updated_at: now,
      answer,
    };
    db.joinRequests.push(row);
    const { answer: _a, ...rest } = row;
    void _a;
    return rest;
  });
}

function toCard(club: GetClub): ClubCard {
  const extra = mockDb().extras[club.id];
  const work = extra?.workId ? seedWorks.find((w) => w.id === extra.workId) : undefined;
  return {
    ...club,
    current_book: work
      ? { work_id: work.id, title: work.canonical_title, author: work.authors.map((au) => au.name).join(", ") || null, cover_url: work.cover_url }
      : null,
    language_codes: extra?.languages ?? languageCodes(club.language),
    active_this_week: extra?.activeThisWeek ?? false,
    cover_tone: extra?.tone ?? null,
  };
}

function matchesSize(count: number, size: ClubDiscoveryParams["size"]): boolean {
  switch (size) {
    case "lt20":
      return count < 20;
    case "20to100":
      return count >= 20 && count <= 100;
    case "gt100":
      return count > 100;
    default:
      return true;
  }
}

function discover(params: ClubDiscoveryParams): ClubDiscoveryResult {
  const { q = "", types = [], genres = [], languages = [], size = "any", activeThisWeek = false, sort = "popular", page = 1, size_per_page = 6 } = params;
  const term = q.trim().toLowerCase();
  const cards = mockDb()
    .clubs.filter((c) => c.club_type !== "secret" && !c.is_archived)
    .map(toCard);

  const base = cards.filter(
    (c) =>
      (!term ||
        c.name.toLowerCase().includes(term) ||
        (c.description ?? "").toLowerCase().includes(term) ||
        (c.current_book?.title ?? "").toLowerCase().includes(term) ||
        (c.current_book?.author ?? "").toLowerCase().includes(term)) &&
      (genres.length === 0 || c.genres.some((g) => genres.includes(g.slug))) &&
      matchesSize(c.member_count, size) &&
      (!activeThisWeek || c.active_this_week),
  );
  const byType = (c: ClubCard) => types.length === 0 || types.includes(c.club_type as "public" | "private");
  const byLang = (c: ClubCard) => languages.length === 0 || c.language_codes.some((l) => languages.includes(l));

  const results = base.filter((c) => byType(c) && byLang(c));
  const activity = (c: ClubCard) => mockDb().extras[c.id]?.activity ?? 0;
  results.sort((a, b) =>
    sort === "newest" ? b.created_at.localeCompare(a.created_at) : sort === "most_active" ? activity(b) - activity(a) : b.member_count - a.member_count,
  );

  const total = results.length;
  const totalPages = Math.max(1, Math.ceil(total / size_per_page));
  const current = Math.min(Math.max(1, page), totalPages);
  const count = (list: ClubCard[], pick: (c: ClubCard) => string[]) =>
    Object.entries(
      list.reduce<Record<string, number>>((acc, c) => {
        for (const v of pick(c)) acc[v] = (acc[v] ?? 0) + 1;
        return acc;
      }, {}),
    ).map(([value, n]) => ({ value, count: n }));

  return {
    items: results.slice((current - 1) * size_per_page, current * size_per_page),
    page: current,
    size: size_per_page,
    total_items: total,
    total_pages: totalPages,
    facets: {
      types: count(base.filter(byLang), (c) => [c.club_type]),
      languages: count(base.filter(byType), (c) => c.language_codes),
    },
  };
}

function inviteStatus(row: MockInviteRow): InviteLinkStatus {
  if (row.revoked_at) return "revoked";
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return "expired";
  if (row.max_uses !== null && row.uses >= row.max_uses) return "used_up";
  return "active";
}

function toInviteLink(row: MockInviteRow): InviteLink {
  const creator = mockAccounts.byId(row.created_by_id);
  return {
    ...row,
    created_by_username: creator?.username ?? null,
    created_by_fullname: creator?.fullname ?? null,
    status: inviteStatus(row),
  };
}

function findInvite(code: string): MockInviteRow | undefined {
  const key = code.trim().toUpperCase();
  return mockDb().invites.find((i) => i.code === key);
}

function randomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  return `${pick()}-${pick()}`;
}
