/**
 * `api.staff` and `api.platform` over the FastAPI backend (phase 9).
 * Every staff endpoint exists; only list filters the backend lacks are applied
 * here on the client (user search by name, complaint search by text).
 */
import type { PlatformApi, StaffApi } from "./contract-staff";
import { request } from "./http";
import type {
  AssignUnassignedClubsResult,
  GetAdminClub,
  GetAdminUser,
  GetAnnouncement,
  GetAuditLog,
  GetAuthor,
  ComplaintTarget,
  GetComplaint,
  GetProfile,
  GetFeatureFlag,
  GetGenre,
  GetLibrarianSubmission,
  GetPlatformClubAnalytics,
  GetPlatformManagerLoad,
  GetPlatformUserAnalytics,
  GetSeries,
  GetWork,
} from "./types";

type Query = Record<string, string | number | boolean | null | undefined>;

const put = (path: string, body?: unknown) => request<void>(path, { method: "PUT", body });
const del = (path: string) => request<void>(path, { method: "DELETE" });
const post = <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body });
const q = (term?: string): Query => ({ q: term?.trim() || undefined });

/** Authors, series and genres share the same librarian routes. */
function entity<T>(publicBase: string, librarianBase: string) {
  return {
    list: (term?: string) => request<T[]>(`${publicBase}/`, { query: q(term) }),
    create: <C>(body: C) => post<T>(`${librarianBase}/`, body),
    update: <U>(id: number, body: U) => put(`${librarianBase}/${id}`, body),
    remove: (id: number) => del(`${librarianBase}/${id}`),
    works: (id: number) => request<GetWork[]>(`${publicBase}/${id}/works`),
    unlink: (id: number, workId: number) => put(`${librarianBase}/${id}/work/${workId}/remove`),
  };
}

const authors = entity<GetAuthor>("/authors", "/librarian/author");
const series = entity<GetSeries>("/series", "/librarian/series");
const genres = entity<GetGenre>("/genres", "/librarian/genre");

export const realStaffApi: StaffApi = {
  librarian: {
    submissions: (filter = {}) =>
      request<GetLibrarianSubmission[]>("/librarian/submission/", {
        query: { ...q(filter.q), status: filter.status, order_by: "-created_at" },
      }),
    approve: (id) => put(`/librarian/submission/${id}/approve`),
    reject: (id) => put(`/librarian/submission/${id}/reject`),
    setWork: (id, workId) => put(`/librarian/submission/${id}/set-work`, { resulting_work_id: workId }),
    works: {
      list: (term) => request<GetWork[]>("/works/", { query: q(term) }),
      create: (body) => post<GetWork>("/librarian/work/", body),
      update: (id, body) => put(`/librarian/work/${id}`, body),
      remove: (id) => del(`/librarian/work/${id}`),
      merge: (targetId, sourceId) =>
        request<GetWork>(`/librarian/work/${targetId}/merge`, { method: "PUT", body: { source_work_id: sourceId } }),
    },
    authors: {
      ...authors,
      link: (id, workId) => put(`/librarian/author/${id}/work/add`, { work_id: workId, author_id: id }),
    },
    series: {
      ...series,
      link: (id, workId, sequence) =>
        put(`/librarian/series/${id}/work/add`, { work_id: workId, series_id: id, sequence_number: sequence ?? null }),
    },
    genres: {
      ...genres,
      link: (id, workId) => put(`/librarian/genre/${id}/work/add`, { work_id: workId, genre_id: id }),
    },
  },

  complaints: {
    async list(filter = {}) {
      const { q: term, club_id, ...rest } = filter;
      let list = await request<GetComplaint[]>("/admin/complaint/", { query: { ...rest, order_by: "-created_at" } });
      // [pending backend] no club filter yet: only complaints about the club itself can be matched
      // here (posts don't say which club they are in).
      if (club_id !== undefined) list = list.filter((c) => c.object_type === "club" && c.object_id === club_id);
      // The backend `q` searches by id only; search the comment and reporter here.
      const needle = term?.trim().toLowerCase();
      if (!needle) return list;
      return list.filter(
        (c) =>
          String(c.id) === needle ||
          String(c.object_id) === needle ||
          c.comment?.toLowerCase().includes(needle) ||
          c.reporter_username?.toLowerCase().includes(needle),
      );
    },
    async target(c) {
      const empty: ComplaintTarget = { excerpt: null, user_id: null, username: null, club_id: null, club_name: null, href: null };
      // [pending backend] posts, reviews and comments can't be read by id; users and clubs can.
      if (c.object_type === "user") {
        const p = await request<GetProfile>(`/profile/${c.object_id}`).catch(() => null);
        return { ...empty, user_id: c.object_id, username: p?.username ?? null, href: `/profil/${c.object_id}` };
      }
      if (c.object_type === "club") {
        const club = await request<GetAdminClub>(`/admin/clubs/${c.object_id}`).catch(() => null);
        if (!club) return empty;
        return { ...empty, excerpt: club.description, user_id: club.owner_id, username: club.owner_username, club_id: club.id, club_name: club.name, href: `/davra/${club.id}` };
      }
      return empty;
    },
    resolve: (id) => put(`/admin/complaint/${id}/resolve`),
    dismiss: (id) => put(`/admin/complaint/${id}/dismiss`),
    removeContent: (id) => put(`/admin/complaint/${id}/remove-content`),
    warn: (id, message) => put(`/admin/complaint/${id}/warn`, { message }),
    suspend: (id) => put(`/admin/complaint/${id}/suspend`),
    ban: (id) => put(`/admin/complaint/${id}/ban`),
  },

  users: {
    async list(filter = {}) {
      const { q: term, ...rest } = filter;
      const list = await request<GetAdminUser[]>("/admin/users/", { query: { ...rest, order_by: "-created_at" } });
      // The backend `q` matches the id only; also match username and email here.
      const needle = term?.trim().toLowerCase().replace(/^@/, "");
      if (!needle) return list;
      return list.filter((u) => String(u.id) === needle || u.username.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle));
    },
    get: (id) => request<GetAdminUser>(`/admin/users/${id}`),
    setRole: (id, role) => put(`/admin/users/${id}/role`, { role }),
    setActive: (id, isActive) => put(`/admin/users/${id}/activity`, { is_active: isActive }),
    remove: (id) => del(`/admin/users/${id}`),
  },

  clubs: {
    list: (filter = {}) =>
      request<GetAdminClub[]>("/admin/clubs/", { query: { ...filter, q: filter.q?.trim() || undefined, order_by: "-created_at" } }),
    assigned: () => request<GetAdminClub[]>("/admin/clubs/assigned"),
    get: (id) => request<GetAdminClub>(`/admin/clubs/${id}`),
    archive: (id) => put(`/admin/clubs/${id}/archive`),
    unarchive: (id) => put(`/admin/clubs/${id}/unarchive`),
    managers: () => request<GetPlatformManagerLoad[]>("/admin/clubs/managers"),
    assignUnassigned: () => post<AssignUnassignedClubsResult>("/admin/clubs/assign-unassigned").then((r) => r.assigned),
    setManager: (clubId, userId) => put(`/admin/clubs/${clubId}/manager`, { user_id: userId }),
  },

  analytics: {
    users: () => request<GetPlatformUserAnalytics>("/admin/analytics/users/"),
    clubs: () => request<GetPlatformClubAnalytics>("/admin/analytics/clubs/"),
  },

  flags: {
    list: (filter = {}) => request<GetFeatureFlag[]>("/admin/feature-flags/", { query: { ...filter, q: filter.q?.trim() || undefined } }),
    create: (body) => post<GetFeatureFlag>("/admin/feature-flags/", body),
    update: (id, body) => put(`/admin/feature-flags/${id}`, body),
    setEnabled: (id, enabled) => put(`/admin/feature-flags/${id}/${enabled ? "enable" : "disable"}`),
    remove: (id) => del(`/admin/feature-flags/${id}`),
  },

  announcements: {
    list: (filter = {}) =>
      request<GetAnnouncement[]>("/admin/announcements/", {
        query: { ...filter, q: filter.q?.trim() || undefined, order_by: "-created_at" },
      }),
    create: (body) => post<GetAnnouncement>("/admin/announcements/", body),
    update: (id, body) => put(`/admin/announcements/${id}`, body),
    setPublished: (id, published) => put(`/admin/announcements/${id}/${published ? "publish" : "unpublish"}`),
    remove: (id) => del(`/admin/announcements/${id}`),
  },

  audit: {
    list: (filter = {}) => request<GetAuditLog[]>("/admin/audit-log/", { query: { ...filter, order_by: "-created_at" } }),
  },
};

export const realPlatformApi: PlatformApi = {
  announcements: () => request<GetAnnouncement[]>("/announcements/", { auth: false }),
  flags: () => request<Record<string, boolean>>("/feature-flags/"),
};
