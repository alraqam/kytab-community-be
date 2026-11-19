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
  GetFeatureFlag,
  GetGenre,
  GetLibrarianSubmission,
  GetPlatformClubAnalytics,
  GetPlatformManagerLoad,
  GetPlatformUserAnalytics,
  GetSeries,
  GetWork,
  PageResult,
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
    approve: (id, workId) => put(`/librarian/submission/${id}/approve`, workId ? { resulting_work_id: workId } : undefined),
    reject: (id) => put(`/librarian/submission/${id}/reject`),
    setWork: (id, workId) => put(`/librarian/submission/${id}/set-work`, { resulting_work_id: workId }),
    works: {
      list: (term) => request<PageResult<GetWork>>("/works/", { query: { ...q(term), size: 50 } }).then((r) => r.items),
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
    // `q` matches the complaint or object id, the comment and the reporter; `club_id` also
    // covers posts in the club's threads.
    list: ({ q, status__in, ...rest } = {}) =>
      request<PageResult<GetComplaint>>("/admin/complaint/", {
        query: { ...rest, status__in: status__in?.join(",") || undefined, q: q?.trim() || undefined, order_by: "-created_at" },
      }),
    async target(c) {
      const t = await request<{
        excerpt: string | null;
        user_id: number | null;
        username: string | null;
        club_id: number | null;
        club_name: string | null;
        thread_id: number | null;
        work_id: number | null;
      }>(`/admin/complaint/${c.id}/target`);
      const href =
        c.object_type === "post" && t.club_id && t.thread_id
          ? `/davra/${t.club_id}/muhokamalar/${t.thread_id}`
          : c.object_type === "club" && t.club_id
            ? `/davra/${t.club_id}`
            : (c.object_type === "review" || c.object_type === "comment") && t.work_id
              ? `/kitoblar/${t.work_id}`
              : c.object_type === "user" && t.user_id
                ? `/profil/${t.username ?? t.user_id}`
                : null;
      const { thread_id: _t, work_id: _w, ...rest } = t;
      void _t;
      void _w;
      return { ...rest, href } satisfies ComplaintTarget;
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
      const needle = term?.trim().toLowerCase().replace(/^@/, "");
      // The backend `q` searches username and email; an id opens that one user.
      if (needle && /^\d+$/.test(needle)) {
        const user = await request<GetAdminUser>(`/admin/users/${needle}`).catch(() => null);
        return { items: user ? [user] : [], page: 1, size: rest.size ?? 50, total_items: user ? 1 : 0, total_pages: user ? 1 : 0, has_next_page: false };
      }
      return request<PageResult<GetAdminUser>>("/admin/users/", { query: { ...rest, q: needle || undefined, order_by: "-created_at" } });
    },
    get: (id) => request<GetAdminUser>(`/admin/users/${id}`),
    setRole: (id, role) => put(`/admin/users/${id}/role`, { role }),
    setActive: (id, isActive) => put(`/admin/users/${id}/activity`, { is_active: isActive }),
    remove: (id) => del(`/admin/users/${id}`),
  },

  clubs: {
    list: (filter = {}) =>
      request<PageResult<GetAdminClub>>("/admin/clubs/", { query: { ...filter, q: filter.q?.trim() || undefined, order_by: "-created_at" } }),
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
    list: (filter = {}) => request<PageResult<GetAuditLog>>("/admin/audit-log/", { query: { ...filter, order_by: "-created_at" } }),
  },
};

export const realPlatformApi: PlatformApi = {
  announcements: () => request<GetAnnouncement[]>("/announcements/", { auth: false }),
  flags: () => request<Record<string, boolean>>("/feature-flags/"),
};
