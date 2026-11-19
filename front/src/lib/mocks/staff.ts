/**
 * Mock adapter for `api.staff` and `api.platform` (phase 9). State lives under
 * `kd.mock.staff.v1`; the catalog under `kd.mock.catalog.v1` (catalog-store.ts).
 * Log in as nigora (admin), rustam / farrux (platform moderators) or zarina
 * (librarian) to try the staff tools. Permissions follow the backend.
 */
import type { PlatformApi, StaffApi } from "@/lib/api/contract-staff";
import { ApiError } from "@/lib/api/http";
import type {
  AuditLogAction,
  PageResult,
  ComplaintTarget,
  GetAdminClub,
  GetAdminUser,
  GetAnnouncement,
  GetAuditLog,
  GetClub,
  GetComplaint,
  GetFeatureFlag,
  GetLibrarianSubmission,
  GetWork,
  MonthlyCount,
  UserRole,
} from "@/lib/api/types";
import { isAdmin, isLibrarian, isStaff } from "@/lib/auth/roles";
import { mockAccounts, type MockAccount } from "./accounts";
import { catalog } from "./catalog-store";
import { extraPeople, roomDb, roomMutate } from "./club-room-store";
import { mockDb, mutate as clubMutate } from "./db";
import { libraryStore } from "./library";
import { createStore, fail, reply } from "./respond";

const iso = (daysAgo: number, hours = 0) => new Date(Date.now() - daysAgo * 86_400_000 - hours * 3_600_000).toISOString();

/* ---------- state ---------- */

interface UserPatch {
  role?: UserRole;
  is_active?: boolean;
  deleted_at?: string | null;
}

interface StaffState {
  complaints: GetComplaint[];
  flags: GetFeatureFlag[];
  announcements: GetAnnouncement[];
  audit: GetAuditLog[];
  /** clubId → platform moderator id (null = unassigned). */
  managers: Record<number, number | null>;
  previousManagers: Record<number, number | null>;
  /** Users who are not mock logins (names in club lists). */
  userPatches: Record<number, UserPatch>;
  submissionsSeeded: boolean;
  nextId: number;
}

const RUSTAM = 91;
const FARRUX = 92;
const NIGORA = 90;

function seed(): StaffState {
  const reviews = libraryStore.get().reviews;
  const spoilerReview = reviews.find((r) => r.user_id === 7 && r.work_id === 3)?.id ?? 1;
  const comment = libraryStore.get().comments[0]?.id ?? 1;
  const c = (
    id: number,
    reporter: [number, string],
    object_type: GetComplaint["object_type"],
    object_id: number,
    category: GetComplaint["category"],
    comment: string | null,
    days: number,
    extra: Partial<GetComplaint> = {},
  ): GetComplaint => ({
    id,
    reporter_id: reporter[0],
    reporter_username: reporter[1],
    object_type,
    object_id,
    category,
    comment,
    status: "pending",
    is_escalated: false,
    resolved_by_id: null,
    resolved_by_username: null,
    created_at: iso(days, 2),
    resolved_at: null,
    ...extra,
  });

  return {
    complaints: [
      c(701, [3, "aziza"], "review", spoilerReview, "other", "Spoyler belgilangan, lakin birinchi jumladayoq oxiri aytib qo'yilgan.", 0),
      c(702, [6, "nodir"], "user", 113, "spam", "Har bir klubda bir xil reklama havolasini qoldiryapti. Uch klubda ko'rdim.", 0, { is_escalated: true }),
      c(703, [2, "sardor"], "comment", comment, "abuse", "Taqriz muallifini haqorat qilgan.", 1),
      c(704, [5, "kamola"], "club", 4, "inappropriate", "Klub tavsifida kitobga aloqasi yo'q siyosiy chaqiriqlar bor.", 2),
      c(705, [4, "javohir"], "user", 112, "abuse", null, 3),
      c(706, [8, "bekzod"], "review", spoilerReview, "spam", "Takroriy shikoyat.", 9, {
        status: "dismissed",
        resolved_by_id: RUSTAM,
        resolved_by_username: "rustam",
        resolved_at: iso(8),
      }),
      c(707, [3, "aziza"], "user", 113, "spam", "Kitob sotish e'lonlari.", 14, {
        status: "reviewed",
        resolved_by_id: NIGORA,
        resolved_by_username: "nigora",
        resolved_at: iso(13),
      }),
    ],
    flags: [
      flag(1, "reading_streaks", "O'qish seriyasi", "Kunlik o'qish seriyasi va eslatmalar.", true, 100, 40),
      flag(2, "feed_ranking_v2", "Lenta tartiblash v2", "Bosh sahifa lentasini qiziqishlarga ko'ra tartiblash.", true, 25, 18),
      flag(3, "club_voice_rooms", "Ovozli xonalar", "Klub uchrashuvlari uchun ichki ovozli xona.", false, 0, 9),
      flag(4, "theme_switcher", "Mavzu almashtirish", "Tungi va iliq mavzular. Dizayn tayyor bo'lganda yoqiladi.", false, 0, 3),
    ],
    announcements: [
      {
        id: 1,
        created_by_id: NIGORA,
        created_by_username: "nigora",
        title: "Goodreads'dan import ishga tushdi",
        body: "Javoningizni bir necha daqiqada ko'chiring: Javonim → Import bo'limida CSV faylni yuklang.",
        is_published: true,
        published_at: iso(2),
        created_at: iso(3),
      },
      {
        id: 2,
        created_by_id: RUSTAM,
        created_by_username: "rustam",
        title: "Texnik ishlar: 20-noyabr, 02:00–03:00",
        body: "Bu vaqtda sayt bir necha daqiqa ishlamasligi mumkin. Noqulaylik uchun uzr.",
        is_published: false,
        published_at: null,
        created_at: iso(1),
      },
    ],
    audit: [
      log(1, NIGORA, "nigora", "complaint_resolved", "complaint", 707, null, 13),
      log(2, RUSTAM, "rustam", "complaint_dismissed", "complaint", 706, null, 8),
      log(3, NIGORA, "nigora", "club_manager_assigned", "club", 4, `Assigned to platform moderator ${FARRUX}`, 6),
      log(4, NIGORA, "nigora", "feature_flag_enabled", "feature_flag", 2, null, 5),
      log(5, NIGORA, "nigora", "announcement_published", "announcement", 1, null, 2),
      log(6, NIGORA, "nigora", "user_role_updated", "user", 93, null, 20),
    ],
    managers: {},
    previousManagers: {},
    userPatches: {},
    submissionsSeeded: false,
    nextId: 800,
  };
}

function flag(id: number, key: string, name: string, description: string, on: boolean, pct: number, days: number): GetFeatureFlag {
  return {
    id,
    created_by_id: NIGORA,
    created_by_username: "nigora",
    key,
    name,
    description,
    is_enabled: on,
    rollout_percentage: pct,
    created_at: iso(days),
  };
}

function log(
  id: number,
  actor_id: number,
  actor_username: string,
  action: AuditLogAction,
  object_type: string,
  object_id: number,
  details: string | null,
  days: number,
): GetAuditLog {
  return { id, actor_id, actor_username, action, object_type, object_id, details, created_at: iso(days, 1) };
}

const store = createStore<StaffState>("kd.mock.staff.v1", seed);

/** Clubs get a platform moderator round-robin on first use (like the backend's least-loaded rule). */
function managerOf(state: StaffState, clubId: number, index: number): number | null {
  if (!(clubId in state.managers)) state.managers[clubId] = index % 5 === 4 ? null : index % 2 === 0 ? RUSTAM : FARRUX;
  return state.managers[clubId];
}

/**
 * Backend `has_staff_club_access`: admins see every club, a platform moderator the clubs
 * assigned to them. Used by the club-room mocks so staff can read clubs they don't belong to.
 */
export function staffHasClubAccess(clubId: number, userId: number | null | undefined): boolean {
  const account = userId ? mockAccounts.byId(userId) : undefined;
  if (!account) return false;
  if (account.role === "admin") return true;
  if (account.role !== "moderator") return false;
  const clubs = mockDb().clubs;
  const index = clubs.findIndex((c) => c.id === clubId);
  if (index < 0 || clubs[index].is_archived) return false;
  const state = store.get();
  return (clubId in state.managers ? state.managers[clubId] : managerOf({ ...state, managers: { ...state.managers } }, clubId, index)) === account.id;
}

function ensureSeeds() {
  const state = store.get();
  if (state.submissionsSeeded) return;
  store.mutate((s) => {
    s.submissionsSeeded = true;
    mockDb().clubs.forEach((club, i) => managerOf(s, club.id, i));
  });
  libraryStore.mutate((lib) => {
    const sub = (title: string, language: string, author: string, isbn: string | null, uid: number, username: string, days: number): GetLibrarianSubmission => ({
      id: libraryStore.newId(lib),
      submitted_by_id: uid,
      submitted_by_username: username,
      title,
      language,
      author_name: author,
      isbn,
      cover_url: null,
      status: "pending",
      reviewed_by_id: null,
      reviewed_by_username: null,
      reviewed_at: null,
      resulting_work_id: null,
      resulting_work_title: null,
      created_at: iso(days, 3),
    });
    lib.submissions.push(
      sub("Kecha va kunduz", "uz", "Abdulhamid Cho'lpon", "9789943012345", 3, "aziza", 0),
      sub("Ikki eshik orasi", "uz", "O'tkir Hoshimov", null, 2, "sardor", 1),
      sub("Сто лет одиночества", "ru", "Габриэль Гарсиа Маркес", "9785170905850", 4, "javohir", 2),
      sub("Norwegian Wood", "en", "Haruki Murakami", "9780099448822", 6, "nodir", 4),
    );
  });
}

/* ---------- people ---------- */

function nameOf(id: number | null): string | null {
  if (id == null) return null;
  return mockAccounts.byId(id)?.username ?? extraPeople.find((p) => p.id === id)?.username ?? null;
}

function allUsers(): GetAdminUser[] {
  const patches = store.get().userPatches;
  const fromAccounts = mockAccounts.all().map(
    (a: MockAccount): GetAdminUser => ({
      id: a.id,
      email: a.email,
      username: a.username,
      role: a.role ?? "user",
      is_active: a.active ?? true,
      is_verified: a.verified,
      is_deleted: !!a.deletedAt,
      deleted_at: a.deletedAt ?? null,
      created_at: a.createdAt,
    }),
  );
  const fromPeople = extraPeople
    .filter((p) => !fromAccounts.some((u) => u.id === p.id))
    .map((p, i): GetAdminUser => {
      const patch = patches[p.id] ?? {};
      return {
        id: p.id,
        email: `${p.username.replace(/\W/g, "")}@mail.uz`,
        username: p.username,
        role: patch.role ?? "user",
        is_active: patch.is_active ?? true,
        is_verified: true,
        is_deleted: !!patch.deleted_at,
        deleted_at: patch.deleted_at ?? null,
        created_at: iso(30 + i * 9),
      };
    });
  return [...fromAccounts, ...fromPeople];
}

function patchUser(id: number, patch: UserPatch) {
  if (mockAccounts.byId(id)) {
    mockAccounts.update(id, {
      ...(patch.role !== undefined && { role: patch.role }),
      ...(patch.is_active !== undefined && { active: patch.is_active }),
      ...(patch.deleted_at !== undefined && { deletedAt: patch.deleted_at }),
    });
    return;
  }
  store.mutate((s) => {
    s.userPatches[id] = { ...s.userPatches[id], ...patch };
  });
}

/* ---------- permission helpers ---------- */

// "librarian-read": the submission queue, which admins may also read (FR-ADM-01).
type Need = "staff" | "admin" | "librarian" | "librarian-read";

function me(): MockAccount {
  const id = mockAccounts.currentId;
  const account = id ? mockAccounts.byId(id) : undefined;
  if (!account) throw new ApiError(401, "Not authenticated");
  return account;
}

function allowed(role: UserRole | undefined, need: Need) {
  if (need === "librarian-read") return isLibrarian(role) || isAdmin(role);
  return need === "admin" ? isAdmin(role) : need === "staff" ? isStaff(role) : isLibrarian(role);
}

/** Runs `fn` as the signed-in staff member; ApiErrors thrown inside become rejections. */
function as<T>(need: Need, fn: (actor: MockAccount) => T): Promise<T> {
  try {
    const actor = me();
    if (!allowed(actor.role, need)) return fail(403, "You do not have permission to perform this action");
    ensureSeeds();
    return reply(fn(actor));
  } catch (e) {
    if (e instanceof ApiError) return fail(e.status, e.detail);
    throw e;
  }
}

function audit(actor: MockAccount, action: AuditLogAction, object_type: string, object_id: number, details: string | null = null) {
  store.mutate((s) => {
    s.audit.unshift({ id: ++s.nextId, actor_id: actor.id, actor_username: actor.username, action, object_type, object_id, details, created_at: new Date().toISOString() });
  });
}

const notFound = (what: string) => new ApiError(404, `${what} not found`);
const includes = (text: string | null | undefined, needle: string) => !!text && text.toLowerCase().includes(needle);

/** One page of an already filtered list, like the backend PageResult. */
function pageOf<T>(list: T[], { page = 1, size = 50 }: { page?: number; size?: number }): PageResult<T> {
  const totalPages = list.length ? Math.ceil(list.length / size) : 0;
  return { items: list.slice((page - 1) * size, page * size), page, size, total_items: list.length, total_pages: totalPages, has_next_page: page < totalPages };
}

/* ---------- complaints (platform list = own seed + club complaints) ---------- */

function allComplaints(): GetComplaint[] {
  return [...store.get().complaints, ...roomDb().complaints].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function updateComplaint(id: number, patch: Partial<GetComplaint>) {
  if (store.get().complaints.some((c) => c.id === id)) {
    store.mutate((s) => Object.assign(s.complaints.find((c) => c.id === id)!, patch));
  } else {
    roomMutate((db) => Object.assign(db.complaints.find((c) => c.id === id)!, patch));
  }
}

function pendingComplaint(id: number): GetComplaint {
  const c = allComplaints().find((x) => x.id === id);
  if (!c) throw notFound("Complaint");
  if (c.status !== "pending") throw new ApiError(400, "Complaint status error");
  return c;
}

function targetOf(c: GetComplaint): ComplaintTarget {
  const empty: ComplaintTarget = { excerpt: null, user_id: null, username: null, club_id: null, club_name: null, href: null };
  switch (c.object_type) {
    case "user": {
      const name = nameOf(c.object_id);
      return { ...empty, user_id: c.object_id, username: name, href: name ? `/profil/${name}` : null };
    }
    case "club": {
      const club = mockDb().clubs.find((x) => x.id === c.object_id);
      return club
        ? { ...empty, excerpt: club.description, club_id: club.id, club_name: club.name, user_id: club.owner_id, username: club.owner_username, href: `/davra/${club.id}` }
        : empty;
    }
    case "review": {
      const r = libraryStore.get().reviews.find((x) => x.id === c.object_id);
      return r ? { ...empty, excerpt: r.text, user_id: r.user_id, username: r.username, href: `/kitoblar/${r.work_id}` } : empty;
    }
    case "comment": {
      const lib = libraryStore.get();
      const cm = lib.comments.find((x) => x.id === c.object_id);
      const review = cm ? lib.reviews.find((r) => r.id === cm.review_id) : undefined;
      return cm ? { ...empty, excerpt: cm.text, user_id: cm.user_id, username: cm.username, href: review ? `/kitoblar/${review.work_id}` : null } : empty;
    }
    case "post": {
      const post = roomDb().posts.find((p) => p.id === c.object_id);
      const thread = post ? roomDb().threads.find((t) => t.id === post.thread_id) : undefined;
      const clubId = thread?.session_id ? mockDb().sessions.find((x) => x.id === thread.session_id)?.club_id : (thread as { club_id?: number } | undefined)?.club_id;
      const club = mockDb().clubs.find((x) => x.id === clubId);
      return post
        ? { ...empty, excerpt: post.body, user_id: post.author_id, username: post.author_username, club_id: club?.id ?? null, club_name: club?.name ?? null, href: club ? `/davra/${club.id}/muhokamalar/${post.thread_id}` : null }
        : empty;
    }
  }
}

/** Backend rule: a complaint belongs to a club when it is about the club or a post in its threads. */
function clubOfComplaint(c: GetComplaint): number | null {
  if (c.object_type === "club") return c.object_id;
  if (c.object_type === "post") return targetOf(c).club_id;
  return null;
}

function resolveAs(actor: MockAccount, id: number, status: "reviewed" | "dismissed") {
  updateComplaint(id, { status, resolved_by_id: actor.id, resolved_by_username: actor.username, resolved_at: new Date().toISOString() });
}

function targetUser(actor: MockAccount, c: GetComplaint): number {
  const uid = targetOf(c).user_id;
  if (uid == null) throw new ApiError(400, "Complaint target user not found");
  const target = allUsers().find((u) => u.id === uid);
  if (!isAdmin(actor.role) && target && target.role !== "user") throw new ApiError(403, "Platform moderators cannot moderate staff accounts");
  return uid;
}

/* ---------- clubs ---------- */

function adminClub(state: StaffState, club: GetClub, index: number): GetAdminClub {
  const managerId = club.is_archived ? null : managerOf(state, club.id, index);
  return {
    ...club,
    opening_reason: club.club_type === "secret" ? "Yopiq kitobxonlar guruhi uchun" : null,
    platform_manager_id: managerId,
    platform_manager_username: nameOf(managerId),
  };
}

function clubsFor(actor: MockAccount): GetAdminClub[] {
  const state = store.get();
  const list = mockDb().clubs.map((club, i) => adminClub(state, club, i));
  return isAdmin(actor.role) ? list : list.filter((c) => c.platform_manager_id === actor.id);
}

function managedClub(actor: MockAccount, clubId: number): GetAdminClub {
  const club = clubsFor(actor).find((c) => c.id === clubId);
  // Archived clubs have no manager, so moderators lose them; admins see all.
  if (!club) throw notFound("Club");
  return club;
}

function eligibleManagers(): GetAdminUser[] {
  return allUsers().filter((u) => u.role === "moderator" && u.is_active && !u.is_deleted);
}

/* ---------- catalog helpers ---------- */

function work(id: number): GetWork {
  const w = catalog.works.find((x) => x.id === id);
  if (!w) throw notFound("Work");
  return w;
}

const byTitle = (a: GetWork, b: GetWork) => a.canonical_title.localeCompare(b.canonical_title);
const matchName = (name: string, q?: string) => !q?.trim() || name.toLowerCase().includes(q.trim().toLowerCase());

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Last six months with counts, oldest first. */
function lastMonths(base: number[], dates: string[]): MonthlyCount[] {
  const now = new Date();
  return base.map((b, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (base.length - 1 - i), 1);
    const key = monthKey(d);
    return { month: key, count: b + dates.filter((x) => x.startsWith(key)).length };
  });
}

/* ---------- adapter ---------- */

export const mockStaffApi: StaffApi = {
  librarian: {
    submissions: (filter = {}) =>
      as("librarian-read", () => {
        const needle = filter.q?.trim().toLowerCase() ?? "";
        return libraryStore
          .get()
          .submissions.filter((s) => (!filter.status || s.status === filter.status) && (!needle || includes(s.title, needle) || includes(s.author_name, needle)))
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
      }),
    approve: (id, workId) =>
      as("librarian", (actor) => {
        // Like the backend: link to the given work, or create the book from the submission.
        const sub = libraryStore.get().submissions.find((s) => s.id === id);
        if (!sub) throw notFound("Submission");
        if (sub.status !== "pending") throw new ApiError(409, "Only submissions with pending status can be changed");
        let target: GetWork;
        if (workId) {
          target = work(workId);
        } else {
          const stamp = new Date().toISOString();
          target = { id: catalog.nextId(), canonical_title: sub.title, description: null, primary_language: sub.language, cover_url: sub.cover_url, authors: [], genres: [], series: [], created_at: stamp, updated_at: stamp };
          catalog.mutate(() => catalog.works.push(target));
        }
        reviewSubmission(actor, id, "approved");
        libraryStore.mutate((lib) => {
          const s = lib.submissions.find((x) => x.id === id)!;
          s.resulting_work_id = target.id;
          s.resulting_work_title = target.canonical_title;
        });
      }),
    reject: (id) => as("librarian", (actor) => reviewSubmission(actor, id, "rejected")),
    setWork: (id, workId) =>
      as("librarian", () => {
        const w = work(workId);
        libraryStore.mutate((lib) => {
          const sub = lib.submissions.find((s) => s.id === id);
          if (!sub) throw notFound("Submission");
          if (sub.status !== "approved") throw new ApiError(400, "Only approved submissions can have work id");
          sub.resulting_work_id = w.id;
          sub.resulting_work_title = w.canonical_title;
        });
      }),

    works: {
      list: (q) => as("librarian", () => catalog.works.filter((w) => matchName(w.canonical_title, q) || matchName(w.authors.map((a) => a.name).join(" "), q)).sort(byTitle)),
      create: (body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const stamp = new Date().toISOString();
            const w: GetWork = { id: catalog.nextId(), ...body, cover_url: null, authors: [], genres: [], series: [], created_at: stamp, updated_at: stamp };
            catalog.works.push(w);
            return w;
          }),
        ),
      update: (id, body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            Object.assign(work(id), body, { updated_at: new Date().toISOString() });
          }),
        ),
      remove: (id) =>
        as("librarian", () =>
          catalog.mutate(() => {
            work(id);
            catalog.works.splice(catalog.works.findIndex((w) => w.id === id), 1);
            for (const s of catalog.series) s.workIds = s.workIds.filter((w) => w !== id);
          }),
        ),
      merge: (targetId, sourceId) =>
        as("librarian", () => {
          if (targetId === sourceId) throw new ApiError(409, "Cannot merge a work into itself");
          const target = work(targetId);
          const source = work(sourceId);
          catalog.mutate(() => {
            for (const key of ["authors", "genres", "series"] as const) {
              const list = target[key] as { id: number }[];
              for (const item of source[key] as { id: number }[]) if (!list.some((x) => x.id === item.id)) list.push(item);
            }
            for (const s of catalog.series) {
              s.workIds = s.workIds.map((w) => (w === sourceId ? targetId : w)).filter((w, i, arr) => arr.indexOf(w) === i);
            }
            catalog.works.splice(catalog.works.findIndex((w) => w.id === sourceId), 1);
          });
          // Shelves, reviews and submissions move to the kept work.
          libraryStore.mutate((lib) => {
            for (const item of lib.items) if (item.work_id === sourceId) item.work_id = targetId;
            for (const r of lib.reviews) if (r.work_id === sourceId) Object.assign(r, { work_id: targetId, work_title: target.canonical_title });
            for (const s of lib.submissions) if (s.resulting_work_id === sourceId) Object.assign(s, { resulting_work_id: targetId, resulting_work_title: target.canonical_title });
          });
          return target;
        }),
    },

    authors: {
      list: (q) => as("librarian", () => catalog.authors.filter((a) => matchName(a.name, q)).sort((a, b) => a.name.localeCompare(b.name))),
      create: (body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const a = { id: catalog.nextId(), ...body };
            catalog.authors.push(a);
            return a;
          }),
        ),
      update: (id, body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const a = catalog.authors.find((x) => x.id === id);
            if (!a) throw notFound("Author");
            Object.assign(a, body);
            for (const w of catalog.works) w.authors = w.authors.map((x) => (x.id === id ? { ...a } : x));
          }),
        ),
      remove: (id) =>
        as("librarian", () =>
          catalog.mutate(() => {
            if (!catalog.authors.some((a) => a.id === id)) throw notFound("Author");
            catalog.authors.splice(catalog.authors.findIndex((a) => a.id === id), 1);
            for (const w of catalog.works) w.authors = w.authors.filter((x) => x.id !== id);
          }),
        ),
      works: (id) => as("librarian", () => catalog.works.filter((w) => w.authors.some((a) => a.id === id)).sort(byTitle)),
      link: (id, workId) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const a = catalog.authors.find((x) => x.id === id);
            if (!a) throw notFound("Author");
            const w = work(workId);
            if (w.authors.some((x) => x.id === id)) throw new ApiError(409, "Author already linked to this work");
            w.authors.push({ ...a });
          }),
        ),
      unlink: (id, workId) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const w = work(workId);
            w.authors = w.authors.filter((x) => x.id !== id);
          }),
        ),
    },

    series: {
      list: (q) => as("librarian", () => catalog.series.filter((s) => matchName(s.name, q)).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))),
      create: (body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const s = { id: catalog.nextId(), name: body.name, workIds: [] as number[] };
            catalog.series.push(s);
            return { id: s.id, name: s.name };
          }),
        ),
      update: (id, body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const s = catalog.series.find((x) => x.id === id);
            if (!s) throw notFound("Series");
            if (body.name) s.name = body.name;
          }),
        ),
      remove: (id) =>
        as("librarian", () =>
          catalog.mutate(() => {
            if (!catalog.series.some((s) => s.id === id)) throw notFound("Series");
            catalog.series.splice(catalog.series.findIndex((s) => s.id === id), 1);
          }),
        ),
      works: (id) =>
        as("librarian", () => {
          const s = catalog.series.find((x) => x.id === id);
          if (!s) throw notFound("Series");
          return s.workIds.map((w) => catalog.works.find((x) => x.id === w)).filter((w): w is GetWork => !!w);
        }),
      link: (id, workId, sequence) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const s = catalog.series.find((x) => x.id === id);
            if (!s) throw notFound("Series");
            work(workId);
            if (s.workIds.includes(workId)) throw new ApiError(409, "Work already in this series");
            const at = sequence && sequence > 0 ? Math.min(sequence - 1, s.workIds.length) : s.workIds.length;
            s.workIds.splice(at, 0, workId);
          }),
        ),
      unlink: (id, workId) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const s = catalog.series.find((x) => x.id === id);
            if (s) s.workIds = s.workIds.filter((w) => w !== workId);
          }),
        ),
    },

    genres: {
      list: (q) => as("librarian", () => catalog.genres.filter((g) => matchName(`${g.name} ${g.slug}`, q))),
      create: (body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            if (catalog.genres.some((g) => g.slug === body.slug)) throw new ApiError(409, "Genre with this slug already exists");
            const g = { id: catalog.nextId(), ...body };
            catalog.genres.push(g);
            return g;
          }),
        ),
      update: (id, body) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const g = catalog.genres.find((x) => x.id === id);
            if (!g) throw notFound("Genre");
            Object.assign(g, body);
            for (const w of catalog.works) w.genres = w.genres.map((x) => (x.id === id ? { ...g } : x));
          }),
        ),
      remove: (id) =>
        as("librarian", () =>
          catalog.mutate(() => {
            if (!catalog.genres.some((g) => g.id === id)) throw notFound("Genre");
            catalog.genres.splice(catalog.genres.findIndex((g) => g.id === id), 1);
            for (const w of catalog.works) w.genres = w.genres.filter((x) => x.id !== id);
          }),
        ),
      works: (id) => as("librarian", () => catalog.works.filter((w) => w.genres.some((g) => g.id === id)).sort(byTitle)),
      link: (id, workId) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const g = catalog.genres.find((x) => x.id === id);
            if (!g) throw notFound("Genre");
            const w = work(workId);
            if (w.genres.some((x) => x.id === id)) throw new ApiError(409, "Genre already linked to this work");
            w.genres.push({ ...g });
          }),
        ),
      unlink: (id, workId) =>
        as("librarian", () =>
          catalog.mutate(() => {
            const w = work(workId);
            w.genres = w.genres.filter((x) => x.id !== id);
          }),
        ),
    },
  },

  complaints: {
    list: (filter = {}) =>
      as("staff", () => {
        const needle = filter.q?.trim().toLowerCase() ?? "";
        const list = allComplaints().filter(
          (c) =>
            (!filter.status || c.status === filter.status) &&
            (!filter.status__in?.length || filter.status__in.includes(c.status)) &&
            (!filter.created_at__gte || c.created_at >= filter.created_at__gte) &&
            (!filter.object_type || c.object_type === filter.object_type) &&
            (!filter.category || c.category === filter.category) &&
            (filter.is_escalated === undefined || c.is_escalated === filter.is_escalated) &&
            (filter.club_id === undefined || clubOfComplaint(c) === filter.club_id) &&
            (!needle || String(c.id) === needle || String(c.object_id) === needle || includes(c.comment, needle) || includes(c.reporter_username, needle)),
        );
        return pageOf(list, filter);
      }),
    target: (c) => as("staff", () => targetOf(c)),
    resolve: (id) =>
      as("staff", (actor) => {
        pendingComplaint(id);
        resolveAs(actor, id, "reviewed");
        audit(actor, "complaint_resolved", "complaint", id);
      }),
    dismiss: (id) =>
      as("staff", (actor) => {
        pendingComplaint(id);
        resolveAs(actor, id, "dismissed");
        audit(actor, "complaint_dismissed", "complaint", id);
      }),
    removeContent: (id) =>
      as("staff", (actor) => {
        const c = pendingComplaint(id);
        if (c.object_type === "user" || c.object_type === "club") throw new ApiError(400, "This complaint's content cannot be removed");
        if (c.object_type === "review" || c.object_type === "comment") {
          libraryStore.mutate((lib) => {
            if (c.object_type === "review") lib.reviews = lib.reviews.filter((r) => r.id !== c.object_id);
            else lib.comments = lib.comments.filter((x) => x.id !== c.object_id);
          });
        } else {
          roomMutate((db) => {
            db.posts = db.posts.filter((p) => p.id !== c.object_id);
          });
        }
        resolveAs(actor, id, "reviewed");
        audit(actor, "complaint_content_removed", "complaint", id);
      }),
    warn: (id, message) =>
      as("staff", (actor) => {
        const c = pendingComplaint(id);
        targetUser(actor, c);
        audit(actor, "complaint_target_warned", "complaint", id, message);
      }),
    suspend: (id) =>
      as("staff", (actor) => {
        const c = pendingComplaint(id);
        patchUser(targetUser(actor, c), { is_active: false });
        resolveAs(actor, id, "reviewed");
        audit(actor, "complaint_target_suspended", "complaint", id);
      }),
    ban: (id) =>
      as("staff", (actor) => {
        const c = pendingComplaint(id);
        patchUser(targetUser(actor, c), { deleted_at: new Date().toISOString(), is_active: false });
        resolveAs(actor, id, "reviewed");
        audit(actor, "complaint_target_banned", "complaint", id);
      }),
  },

  users: {
    list: (filter = {}) =>
      as("staff", () => {
        const needle = filter.q?.trim().toLowerCase().replace(/^@/, "") ?? "";
        const list = allUsers()
          .filter(
            (u) =>
              (!filter.role || u.role === filter.role) &&
              (filter.is_active === undefined || u.is_active === filter.is_active) &&
              (!filter.username || u.username === filter.username) &&
              (!needle || String(u.id) === needle || includes(u.username, needle) || includes(u.email, needle)),
          )
          .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
        return pageOf(list, filter);
      }),
    get: (id) =>
      as("staff", () => {
        const u = allUsers().find((x) => x.id === id);
        if (!u) throw notFound("User");
        return u;
      }),
    setRole: (id, role) =>
      as("admin", (actor) => {
        if (!allUsers().some((u) => u.id === id)) throw notFound("User");
        patchUser(id, { role });
        audit(actor, "user_role_updated", "user", id);
      }),
    setActive: (id, isActive) =>
      as("staff", (actor) => {
        const u = allUsers().find((x) => x.id === id);
        if (!u) throw notFound("User");
        if (!isAdmin(actor.role) && u.role !== "user") throw new ApiError(403, "Platform moderators cannot moderate staff accounts");
        patchUser(id, { is_active: isActive });
        audit(actor, "user_activity_updated", "user", id);
      }),
    remove: (id) =>
      as("admin", (actor) => {
        if (!allUsers().some((u) => u.id === id)) throw notFound("User");
        patchUser(id, { deleted_at: new Date().toISOString(), is_active: false });
        audit(actor, "user_deleted", "user", id);
      }),
  },

  clubs: {
    list: (filter = {}) =>
      as("staff", (actor) => {
        const needle = filter.q?.trim().toLowerCase() ?? "";
        const list = clubsFor(actor)
          .filter(
            (c) =>
              (!filter.club_type || c.club_type === filter.club_type) &&
              (filter.is_archived === undefined || c.is_archived === filter.is_archived) &&
              (filter.platform_manager_id === undefined || c.platform_manager_id === filter.platform_manager_id) &&
              (filter.platform_manager_id__isnull === undefined || (c.platform_manager_id == null) === filter.platform_manager_id__isnull) &&
              (!needle || includes(c.name, needle) || includes(c.description, needle)),
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return pageOf(list, filter);
      }),
    assigned: () => as("staff", (actor) => clubsFor(actor).filter((c) => c.platform_manager_id === actor.id && !c.is_archived)),
    get: (id) => as("staff", (actor) => managedClub(actor, id)),
    archive: (id) =>
      as("staff", (actor) => {
        const club = managedClub(actor, id);
        if (club.is_archived) throw new ApiError(400, "Club is already archived");
        store.mutate((s) => {
          s.previousManagers[id] = club.platform_manager_id;
          s.managers[id] = null;
        });
        clubMutate((db) => {
          db.clubs.find((c) => c.id === id)!.is_archived = true;
        });
        audit(actor, "club_archived", "club", id);
      }),
    unarchive: (id) =>
      as("staff", (actor) => {
        const club = managedClub(actor, id);
        if (!club.is_archived) throw new ApiError(400, "Club is not archived");
        const eligible = eligibleManagers();
        store.mutate((s) => {
          const prev = s.previousManagers[id];
          const load = (m: number) => Object.entries(s.managers).filter(([cid, v]) => v === m && !mockDb().clubs.find((c) => c.id === Number(cid))?.is_archived).length;
          s.managers[id] = prev && eligible.some((u) => u.id === prev) ? prev : (eligible.sort((a, b) => load(a.id) - load(b.id))[0]?.id ?? null);
        });
        clubMutate((db) => {
          db.clubs.find((c) => c.id === id)!.is_archived = false;
        });
        audit(actor, "club_unarchived", "club", id);
      }),
    managers: () =>
      as("admin", (actor) => {
        const clubs = clubsFor(actor).filter((c) => !c.is_archived);
        return eligibleManagers().map((u) => ({ manager_id: u.id, username: u.username, active_clubs: clubs.filter((c) => c.platform_manager_id === u.id).length }));
      }),
    assignUnassigned: () =>
      as("admin", (actor) => {
        const eligible = eligibleManagers();
        if (!eligible.length) return 0;
        const clubs = clubsFor(actor);
        const load = new Map(eligible.map((u) => [u.id, clubs.filter((c) => !c.is_archived && c.platform_manager_id === u.id).length]));
        const todo = clubs.filter((c) => !c.is_archived && c.platform_manager_id == null);
        store.mutate((s) => {
          for (const club of todo) {
            const [best] = [...load.entries()].sort((a, b) => a[1] - b[1])[0];
            s.managers[club.id] = best;
            load.set(best, load.get(best)! + 1);
          }
        });
        return todo.length;
      }),
    setManager: (clubId, userId) =>
      as("admin", (actor) => {
        if (!mockDb().clubs.some((c) => c.id === clubId)) throw notFound("Club");
        if (!eligibleManagers().some((u) => u.id === userId)) throw new ApiError(400, "User is not an active platform moderator");
        store.mutate((s) => {
          s.managers[clubId] = userId;
        });
        audit(actor, "club_manager_assigned", "club", clubId, `Assigned to platform moderator ${userId}`);
      }),
  },

  analytics: {
    users: () =>
      as("staff", () => {
        const users = allUsers().filter((u) => !u.is_deleted);
        const count = (role: UserRole) => users.filter((u) => u.role === role).length;
        return {
          total_users: users.length + 1240,
          active_users: users.filter((u) => u.is_active).length + 1190,
          verified_users: users.filter((u) => u.is_verified).length + 1105,
          admin_count: count("admin"),
          moderator_count: count("moderator"),
          librarian_count: count("librarian"),
          weekly_active_users: 412,
          monthly_active_users: 873,
          signups_by_month: lastMonths([96, 131, 154, 188, 243, 162], users.map((u) => u.created_at ?? "")).map((m) => ({ month: m.month, signups: m.count })),
        };
      }),
    clubs: () =>
      as("staff", () => {
        const clubs = mockDb().clubs;
        const live = clubs.filter((c) => !c.is_archived);
        return {
          total_clubs: clubs.length,
          active_clubs: live.length,
          archived_clubs: clubs.length - live.length,
          public_clubs: clubs.filter((c) => c.club_type === "public").length,
          private_clubs: clubs.filter((c) => c.club_type === "private").length,
          secret_clubs: clubs.filter((c) => c.club_type === "secret").length,
          total_memberships: clubs.reduce((a, c) => a + c.member_count, 0),
          clubs_created_by_month: lastMonths([2, 3, 2, 4, 5, 3], clubs.map((c) => c.created_at)),
        };
      }),
  },

  flags: {
    list: (filter = {}) =>
      as("admin", () =>
        store
          .get()
          .flags.filter((f) => (filter.is_enabled === undefined || f.is_enabled === filter.is_enabled) && (matchName(f.key, filter.q) || matchName(f.name, filter.q)))
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      ),
    create: (body) =>
      as("admin", (actor) => {
        if (store.get().flags.some((f) => f.key === body.key)) throw new ApiError(409, "Feature flag with this key already exists");
        const f = store.mutate((s) => {
          const created: GetFeatureFlag = { id: ++s.nextId, created_by_id: actor.id, created_by_username: actor.username, ...body, is_enabled: false, created_at: new Date().toISOString() };
          s.flags.push(created);
          return created;
        });
        audit(actor, "feature_flag_created", "feature_flag", f.id);
        return f;
      }),
    update: (id, body) =>
      as("admin", (actor) => {
        store.mutate((s) => {
          const f = s.flags.find((x) => x.id === id);
          if (!f) throw notFound("Feature flag");
          Object.assign(f, body);
        });
        audit(actor, "feature_flag_updated", "feature_flag", id);
      }),
    setEnabled: (id, enabled) =>
      as("admin", (actor) => {
        store.mutate((s) => {
          const f = s.flags.find((x) => x.id === id);
          if (!f) throw notFound("Feature flag");
          f.is_enabled = enabled;
        });
        audit(actor, enabled ? "feature_flag_enabled" : "feature_flag_disabled", "feature_flag", id);
      }),
    remove: (id) =>
      as("admin", (actor) => {
        store.mutate((s) => {
          if (!s.flags.some((x) => x.id === id)) throw notFound("Feature flag");
          s.flags = s.flags.filter((x) => x.id !== id);
        });
        audit(actor, "feature_flag_deleted", "feature_flag", id);
      }),
  },

  announcements: {
    list: (filter = {}) =>
      as("staff", () =>
        store
          .get()
          .announcements.filter(
            (a) => (filter.is_published === undefined || a.is_published === filter.is_published) && (matchName(a.title, filter.q) || matchName(a.body, filter.q)),
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      ),
    create: (body) =>
      as("staff", (actor) => {
        const a = store.mutate((s) => {
          const created: GetAnnouncement = {
            id: ++s.nextId,
            created_by_id: actor.id,
            created_by_username: actor.username,
            ...body,
            is_published: false,
            published_at: null,
            created_at: new Date().toISOString(),
          };
          s.announcements.push(created);
          return created;
        });
        audit(actor, "announcement_created", "announcement", a.id);
        return a;
      }),
    update: (id, body) =>
      as("staff", (actor) => {
        store.mutate((s) => {
          const a = s.announcements.find((x) => x.id === id);
          if (!a) throw notFound("Announcement");
          Object.assign(a, body);
        });
        audit(actor, "announcement_updated", "announcement", id);
      }),
    setPublished: (id, published) =>
      as("staff", (actor) => {
        store.mutate((s) => {
          const a = s.announcements.find((x) => x.id === id);
          if (!a) throw notFound("Announcement");
          a.is_published = published;
          a.published_at = published ? new Date().toISOString() : null;
        });
        audit(actor, published ? "announcement_published" : "announcement_unpublished", "announcement", id);
      }),
    remove: (id) =>
      as("staff", (actor) => {
        store.mutate((s) => {
          if (!s.announcements.some((x) => x.id === id)) throw notFound("Announcement");
          s.announcements = s.announcements.filter((x) => x.id !== id);
        });
        audit(actor, "announcement_deleted", "announcement", id);
      }),
  },

  audit: {
    list: (filter = {}) =>
      as("admin", () =>
        store
          .get()
          .audit.filter(
            (e) =>
              (filter.action === undefined || e.action === filter.action) &&
              (filter.actor_id === undefined || e.actor_id === filter.actor_id) &&
              (filter.object_type === undefined || e.object_type === filter.object_type) &&
              (filter.object_id === undefined || e.object_id === filter.object_id),
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      ).then((list) => pageOf(list, filter)),
  },
};

function reviewSubmission(actor: MockAccount, id: number, status: "approved" | "rejected") {
  libraryStore.mutate((lib) => {
    const sub = lib.submissions.find((s) => s.id === id);
    if (!sub) throw notFound("Submission");
    if (sub.status !== "pending") throw new ApiError(409, "Only submissions with pending status can be changed");
    Object.assign(sub, { status, reviewed_by_id: actor.id, reviewed_by_username: actor.username, reviewed_at: new Date().toISOString() });
  });
}

export const mockPlatformApi: PlatformApi = {
  announcements: () => reply(store.get().announcements.filter((a) => a.is_published).sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""))),
  flags: () => {
    const uid = mockAccounts.currentId;
    if (!uid) return fail(401, "Not authenticated");
    // Same idea as the backend: a stable bucket per user and flag.
    return reply(
      Object.fromEntries(
        store.get().flags.map((f) => {
          const bucket = [...`${f.key}:${uid}`].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 100, 7);
          return [f.key, f.is_enabled && bucket < f.rollout_percentage];
        }),
      ),
    );
  },
};
