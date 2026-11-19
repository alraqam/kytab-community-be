import type { Api } from "./contract";
import { request, tokens } from "./http";
import { realActivities, realClubAdmin, realSessions, realThreads } from "./real-club";
import type {
  AuthUser,
  ClubCard,
  ClubDiscoveryParams,
  ClubDiscoveryResult,
  GetEdition,
  GetGenre,
  GetInvitation,
  GetJoinRequest,
  GetConsent,
  GetLegalDocument,
  GetClub,
  GetClubPreview,
  GetMembership,
  GetProfile,
  GetWork,
  InviteLink,
  LoginResult,
  Token,
  ClubCurrentBook,
} from "./types";
import { CATALOG_PAGE_MAX, type PageResult } from "./types";
import { languageCodes } from "@/lib/clubs/labels";
import { realLibraryApi } from "./library-real";
import { realSocial } from "./social-real";
import { realAccountApi } from "./real-account";
import { realPlatformApi, realStaffApi } from "./real-staff";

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
    async resendVerification(email) {
      await request("/auth/resend-verification", { method: "POST", body: { email }, auth: false });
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
    setGenres: (clubId, genreIds) => request(`/clubs/${clubId}`, { method: "PUT", body: { genre_ids: genreIds } }),
    setCoverTone: (clubId, tone) => request(`/clubs/${clubId}`, { method: "PUT", body: { cover_tone: tone } }),
    join: (clubId) => request<GetMembership>(`/clubs/${clubId}/membership/`, { method: "POST" }),
    requestJoin: (clubId, answer) =>
      request<GetJoinRequest>("/join-request/", { method: "POST", body: { club_id: clubId, answer: answer?.trim() || null } }),
    async relation(clubId) {
      const [mine, requests] = await Promise.all([request<GetMembership[]>("/membership/"), request<GetJoinRequest[]>("/join-request/my")]);
      if (mine.some((m) => m.club_id === clubId)) return "member";
      return requests.some((r) => r.club_id === clubId) ? "pending" : "none";
    },
    async joinSettings(clubId) {
      const preview = await request<GetClubPreview>(`/clubs/${clubId}/preview`);
      return { club_id: clubId, join_question: preview.join_question ?? null };
    },
    myMemberships: () => request<GetMembership[]>("/membership/"),
    members: (clubId) => request<GetMembership[]>(`/clubs/${clubId}/membership/members`),
  },

  invites: {
    list: (clubId) => request<InviteLink[]>(`/clubs/${clubId}/invite-link/`),
    create: (clubId, body) => request<InviteLink>(`/clubs/${clubId}/invite-link/`, { method: "POST", body }),
    revoke: (clubId, linkId) => request(`/clubs/${clubId}/invite-link/${linkId}`, { method: "DELETE" }),
    async resolve(code) {
      const landing = await request<{ link: InviteLink; club: GetClub; current_books: ClubCurrentBook[]; member_names: string[] }>(
        `/invite-link/${encodeURIComponent(code)}`,
        { auth: false },
      );
      const book = landing.current_books[0];
      return {
        link: landing.link,
        club: {
          ...toCard(landing.club),
          current_book: book ? { work_id: book.work_id, title: book.title ?? "", author: null, cover_url: null } : null,
        },
        join_question: landing.club.join_question ?? null,
        progress: null, // stage numbers are not part of the landing payload
        member_names: landing.member_names,
      };
    },
    async use(code, answer) {
      const res = await request<{ result: "member" | "pending" }>(`/invite-link/${encodeURIComponent(code)}/use`, {
        method: "POST",
        body: { answer: answer?.trim() || null },
      });
      return res.result;
    },
  },

  invitations: {
    byToken: (token) => request<GetInvitation>("/invitation/email", { query: { token } }),
    accept: (id) => request(`/invitation/${id}/accept`, { method: "PUT" }),
    decline: (id) => request(`/invitation/${id}/decline`, { method: "PUT" }),
  },

  genres: {
    list: () => request<GetGenre[]>("/genres/"),
  },

  // Club room (phases 3–5): see real-club.ts.
  sessions: realSessions,
  threads: realThreads,
  activities: realActivities,
  clubAdmin: realClubAdmin,

  works: {
    // The catalog list is paginated; pickers show the first (most popular) page.
    list: () => request<PageResult<GetWork>>("/works/", { query: { size: CATALOG_PAGE_MAX } }).then((r) => r.items),
    search: (q) =>
      request<PageResult<GetWork>>("/works/", { query: { q: q.trim() || undefined, size: 50 } }).then((r) => r.items),
    get: (workId) => request<GetWork>(`/works/${workId}`),
    editions: (workId) => request<GetEdition[]>(`/works/${workId}/edition`),
  },

  // Phase 7: feed, notifications and profiles (social-real.ts).
  notifications: realSocial.notifications,
  feed: realSocial.feed,
  social: realSocial.social,

  library: realLibraryApi,
  account: realAccountApi,
  staff: realStaffApi,
  platform: realPlatformApi,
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
    active_this_week: preview?.active_this_week ?? false,
  };
}

/** GET /clubs/discover: filters, sorting, paging and facet counts run on the backend. */
async function discoverReal(params: ClubDiscoveryParams): Promise<ClubDiscoveryResult> {
  const { q, types = [], genres = [], languages = [], size = "any", activeThisWeek = false, mine = false, sort = "popular", page = 1, size_per_page = 6 } = params;
  return request<ClubDiscoveryResult>("/clubs/discover", {
    // Lists are comma-separated (fastapi-filter `__in` fields).
    query: {
      q: q?.trim() || undefined,
      club_type__in: types.join(",") || undefined,
      genre__in: genres.join(",") || undefined,
      language__in: languages.join(",") || undefined,
      members: size,
      active_this_week: activeThisWeek || undefined,
      mine: mine || undefined,
      sort_by: sort,
      page,
      size: size_per_page,
    },
    auth: mine,
  });
}
