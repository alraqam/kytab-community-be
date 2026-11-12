import type { Api } from "./contract";
import { request, tokens } from "./http";
import type {
  AuthUser,
  ClubCard,
  ClubDiscoveryParams,
  ClubDiscoveryResult,
  FeedItem,
  GetEdition,
  GetGenre,
  GetInvitation,
  GetJoinRequest,
  GetConsent,
  GetLegalDocument,
  GetClub,
  GetClubEvent,
  GetClubPreview,
  GetMembership,
  GetMilestone,
  GetNotification,
  GetPollResult,
  GetProfile,
  GetReadingSession,
  GetThread,
  GetVotingPoll,
  GetWork,
  LoginResult,
  PageResult,
  PostOrPartial,
  Token,
} from "./types";
import { ApiError } from "./http";
import { mockApi } from "@/lib/mocks/adapter";
import { languageCodes } from "@/lib/clubs/labels";

/** Returns null instead of throwing on 404 (e.g. "no active poll"). */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

const milestoneBase = (clubId: number, sessionId: number, milestoneId: number) =>
  `/clubs/${clubId}/sessions/${sessionId}/milestone/${milestoneId}`;

/** Talks to the FastAPI backend under /api/v1. */
export const realApi: Api = {
  auth: {
    async login({ username, password }) {
      const form = new URLSearchParams({ username, password });
      const result = await request<LoginResult>("/auth/login", { method: "POST", body: form, auth: false });
      if ("access_token" in result) tokens.set(result);
      return result;
    },
    async verifyTwoFactor(body) {
      const token = await request<Token>("/2fa/verify", { method: "POST", body, auth: false });
      tokens.set(token);
      return token;
    },
    async oauth(provider, idToken) {
      const result = await request<LoginResult>(`/auth/oauth/${provider}`, {
        method: "POST",
        body: { id_token: idToken },
        auth: false,
      });
      if ("access_token" in result) tokens.set(result);
      return result;
    },
    async register(body) {
      await request("/auth/register", { method: "POST", body, auth: false });
    },
    async logout() {
      try {
        await request("/auth/logout", { method: "POST", body: { refresh_token: tokens.refresh } });
      } finally {
        tokens.clear();
      }
    },
    me: () => request<AuthUser>("/auth/me"),
    async verifyEmail(token) {
      await request("/auth/verify-email", { query: { token }, auth: false });
    },
    async forgotPassword(email) {
      await request("/auth/forgot-password", { method: "POST", body: { email }, auth: false });
    },
    async resetPassword(body) {
      await request("/auth/reset-password", { method: "POST", body, auth: false });
    },
  },

  legal: {
    currentDocuments: (type) =>
      request<GetLegalDocument[]>("/document/", { query: { is_current: true, document_type: type } }),
    myConsents: () => request<GetConsent[]>("/consent/"),
    consent: (documentId) =>
      request<GetConsent>("/consent/create-consent", { method: "POST", body: { document_id: documentId } }),
  },

  profile: {
    mine: () => request<GetProfile>("/profile/my-profile"),
    get: (userId) => request<GetProfile>(`/profile/${userId}`),
  },

  clubs: {
    listPublic: () => request<GetClub[]>("/clubs/public"),
    preview: (clubId) => request<GetClubPreview>(`/clubs/${clubId}/preview`),
    discover: discoverReal,
    async get(clubId) {
      const listed = (await request<GetClub[]>("/clubs/public")).find((c) => c.id === clubId);
      const preview = await request<GetClubPreview>(`/clubs/${clubId}/preview`);
      return toCard(listed ?? previewToClub(preview), preview);
    },
    create: (body) => request<GetClub>("/clubs/", { method: "POST", body }),
    update: (clubId, body) => request(`/clubs/${clubId}`, { method: "PUT", body }),
    async uploadCover(clubId, file) {
      const form = new FormData();
      form.append("cover", file);
      await request(`/clubs/${clubId}/cover`, { method: "PUT", body: form });
    },
    // [pending backend] no endpoint writes club genres yet.
    setGenres: (clubId, genreIds) => mockApi.clubs.setGenres(clubId, genreIds),
    // [pending backend] no cover colour field yet.
    setCoverTone: (clubId, tone) => mockApi.clubs.setCoverTone(clubId, tone),
    join: (clubId) => request<GetMembership>(`/clubs/${clubId}/membership/`, { method: "POST" }),
    // [pending backend] the join-question answer is not stored yet.
    requestJoin: (clubId) => request<GetJoinRequest>("/join-request/", { method: "POST", body: { club_id: clubId } }),
    async relation(clubId) {
      // [pending backend] there is no "my join requests" endpoint, so "pending" cannot be detected.
      const mine = await request<GetMembership[]>("/membership/");
      return mine.some((m) => m.club_id === clubId) ? "member" : "none";
    },
    // [pending backend]
    joinSettings: (clubId) => mockApi.clubs.joinSettings(clubId),
    myMemberships: () => request<GetMembership[]>("/membership/"),
    members: (clubId) => request<GetMembership[]>(`/clubs/${clubId}/membership/members`),
  },

  // [pending backend] invite links do not exist yet; served by the mock adapter.
  invites: mockApi.invites,

  invitations: {
    byToken: (token) => request<GetInvitation>("/invitation/email", { query: { token } }),
    accept: (id) => request(`/invitation/${id}/accept`, { method: "PUT" }),
    decline: (id) => request(`/invitation/${id}/decline`, { method: "PUT" }),
  },

  genres: {
    list: () => request<GetGenre[]>("/genres/"),
  },

  sessions: {
    async active(clubId) {
      const list = await orNull(request<GetReadingSession[]>(`/clubs/${clubId}/sessions/active`));
      return list?.[0] ?? null;
    },
    milestones: (clubId, sessionId) =>
      request<GetMilestone[]>(`/clubs/${clubId}/sessions/${sessionId}/milestone/`),
    create: (clubId, body) => request<GetReadingSession>(`/clubs/${clubId}/sessions/`, { method: "POST", body }),
    createMilestone: (clubId, sessionId, body) =>
      request<GetMilestone>(`/clubs/${clubId}/sessions/${sessionId}/milestone/`, { method: "POST", body }),
  },

  threads: {
    general: (clubId) => request<GetThread[]>(`/clubs/${clubId}/thread/`),
    forMilestone: (clubId, sessionId, milestoneId) =>
      request<GetThread[]>(`${milestoneBase(clubId, sessionId, milestoneId)}/thread/`),
    posts(thread, clubId) {
      if (thread.is_general || thread.milestone_id == null || thread.session_id == null) {
        return request<PostOrPartial[]>(`/clubs/${clubId}/thread/${thread.id}/post/`);
      }
      return request<PostOrPartial[]>(
        `${milestoneBase(clubId, thread.session_id, thread.milestone_id)}/thread/${thread.id}/post/`,
      );
    },
  },

  activities: {
    futureEvents: (clubId) => request<GetClubEvent[]>(`/clubs/${clubId}/events/future`),
    activePoll: (clubId) => orNull(request<GetVotingPoll>(`/clubs/${clubId}/poll/active`)),
    pollResults: (clubId, pollId) => request<GetPollResult[]>(`/clubs/${clubId}/poll/${pollId}/results`),
  },

  works: {
    list: () => request<GetWork[]>("/works/"),
    search: (q) => request<GetWork[]>("/works/", { query: { q: q.trim() || undefined } }),
    get: (workId) => request<GetWork>(`/works/${workId}`),
    editions: (workId) => request<GetEdition[]>(`/works/${workId}/edition`),
  },

  notifications: {
    list: () => request<GetNotification[]>("/notifications/"),
    unreadCount: () => request<number>("/notifications/unread-count"),
    markRead: (id) => request(`/notifications/${id}/read`, { method: "PUT" }),
    markAllRead: () => request("/notifications/read-all", { method: "PUT" }),
  },

  feed: {
    home: (page) => request<PageResult<FeedItem>>("/feed/home", { query: { ...page } }),
  },
};

/* ---------- discovery on top of GET /clubs/public ---------- */

function previewToClub(p: GetClubPreview): GetClub {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    club_type: p.club_type,
    cover: null,
    language: null,
    owner_id: 0,
    owner_username: null,
    genres: [],
    is_archived: false,
    member_cap: 0,
    member_count: p.member_count,
    created_at: new Date(0).toISOString(),
  };
}

function toCard(club: GetClub, preview?: GetClubPreview): ClubCard {
  const book = preview?.current_books[0];
  return {
    ...club,
    current_book: book ? { work_id: book.work_id, title: book.title ?? "", author: null, cover_url: null } : null,
    language_codes: languageCodes(club.language),
    active_this_week: false, // [pending backend]
    cover_tone: null,
  };
}

/**
 * The backend filters by text and type only, without pagination, so the rest
 * (genre, language, size, sort, paging, facet counts) runs here.
 * [pending backend] "Shu hafta faol" and "Eng faol" need activity data; they are ignored.
 */
async function discoverReal(params: ClubDiscoveryParams): Promise<ClubDiscoveryResult> {
  const { q, types = [], genres = [], languages = [], size = "any", sort = "popular", page = 1, size_per_page = 6 } = params;
  const all = await request<GetClub[]>("/clubs/public", {
    query: { q: q?.trim() || undefined, order_by: sort === "newest" ? "-created_at" : undefined },
  });
  const fits = (n: number) => (size === "lt20" ? n < 20 : size === "20to100" ? n >= 20 && n <= 100 : size === "gt100" ? n > 100 : true);
  const base = all.filter((c) => (genres.length === 0 || c.genres.some((g) => genres.includes(g.slug))) && fits(c.member_count));
  const byType = (c: GetClub) => types.length === 0 || types.includes(c.club_type as "public" | "private");
  const byLang = (c: GetClub) => languages.length === 0 || languageCodes(c.language).some((l) => languages.includes(l));
  const results = base.filter((c) => byType(c) && byLang(c));
  if (sort === "popular") results.sort((a, b) => b.member_count - a.member_count);

  const totalPages = Math.max(1, Math.ceil(results.length / size_per_page));
  const current = Math.min(Math.max(1, page), totalPages);
  const pageItems = results.slice((current - 1) * size_per_page, current * size_per_page);
  const previews = await Promise.all(
    pageItems.map((c) => request<GetClubPreview>(`/clubs/${c.id}/preview`).catch(() => undefined)),
  );
  const tally = (list: GetClub[], pick: (c: GetClub) => string[]) => {
    const counts: Record<string, number> = {};
    for (const c of list) for (const v of pick(c)) counts[v] = (counts[v] ?? 0) + 1;
    return Object.entries(counts).map(([value, count]) => ({ value, count }));
  };
  return {
    items: pageItems.map((c, i) => toCard(c, previews[i])),
    page: current,
    size: size_per_page,
    total_items: results.length,
    total_pages: totalPages,
    facets: {
      types: tally(base.filter(byLang), (c) => [c.club_type]),
      languages: tally(base.filter(byType), (c) => languageCodes(c.language)),
    },
  };
}
