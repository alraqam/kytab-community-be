/**
 * Mock state for the club room (phases 3–5): discussions, progress markers,
 * events, polls, settings, blocks and reports. Kept in its own localStorage
 * key (`kd.mock.club.v3`) next to the shared `kd.mock.db.v1`; clubs,
 * memberships, sessions and milestones stay in the shared store.
 */
import type {
  ClubNotifyLevel,
  ClubSettings,
  GetBlockedMember,
  GetClubComplaint,
  GetClubEvent,
  GetDiscussionPrompt,
  GetEventRSVP,
  GetMembership,
  GetMilestoneProgress,
  GetPollCandidate,
  GetPollVote,
  GetPost,
  GetPostReaction,
  GetReadingSession,
  GetThread,
  GetVotingPoll,
  MemberRole,
  PollNomination,
  RSVPStatus,
} from "@/lib/api/types";
import { addExtraSharedRows, EXTRA_MARKER, extraRoomRows } from "./club-room-extra";
import { mockDb, mutate as mutateShared, type MockJoinRequest } from "./db";
import { seedCandidates, seedEvents, seedMilestones, seedPageCounts, seedPolls, seedPosts, seedThreads, seedUsers, seedVotes, seedWorks } from "./seed";

const KEY = "kd.mock.club.v3";

export interface ClubRoomState {
  threads: GetThread[];
  posts: GetPost[];
  reactions: GetPostReaction[];
  progress: GetMilestoneProgress[];
  prompts: GetDiscussionPrompt[];
  events: GetClubEvent[];
  rsvps: GetEventRSVP[];
  /** `${userId}:${eventId}` → minutes before, null = off. */
  reminders: Record<string, number | null>;
  polls: GetVotingPoll[];
  pollDetails: Record<number, { title: string; description: string | null }>;
  candidates: GetPollCandidate[];
  votes: GetPollVote[];
  nominations: PollNomination[];
  settings: Record<number, ClubSettings>;
  /** `${userId}:${clubId}` */
  notify: Record<string, ClubNotifyLevel>;
  blocked: GetBlockedMember[];
  complaints: GetClubComplaint[];
  nextId: number;
}

/* ---------- extra people (not mock logins, only names in lists) ---------- */

export const extraPeople: { id: number; username: string; fullname: string }[] = [
  { id: 101, username: "otabek.z", fullname: "Otabek Z." },
  { id: 102, username: "nilu.s", fullname: "Nilufar S." },
  { id: 103, username: "dilshod.m", fullname: "Dilshod M." },
  { id: 104, username: "bekzod.y", fullname: "Bekzod Y." },
  { id: 105, username: "shahnoza", fullname: "Shahnoza Q." },
  { id: 106, username: "jasur.b", fullname: "Jasur B." },
  { id: 107, username: "madina.o", fullname: "Madina O." },
  { id: 108, username: "ulugbek", fullname: "Ulug'bek T." },
  { id: 109, username: "zarina", fullname: "Zarina H." },
  { id: 110, username: "sherzod", fullname: "Sherzod A." },
  { id: 111, username: "gulnora", fullname: "Gulnora E." },
  { id: 112, username: "akmal.r", fullname: "Akmal R." },
  { id: 113, username: "kitob_sotaman", fullname: "Kitob Sotaman" },
];

const nameOf = (id: number) => seedUsers.find((u) => u.id === id)?.username ?? extraPeople.find((p) => p.id === id)?.username ?? null;

/* ---------- time helpers ---------- */

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const hoursAgo = (h: number) => minutesAgo(h * 60);
const daysAgo = (d: number) => minutesAgo(d * 1440);

/* ---------- seed ---------- */

/** Extra rows the club room adds to the shared store (members, past sessions, join requests). */
const EXTRA_MEMBERS: [id: number, userId: number, role: MemberRole, joinedDaysAgo: number][] = [
  [9001, 101, "member", 40],
  [9002, 105, "member", 90],
  [9003, 106, "member", 120],
  [9004, 107, "member", 60],
  [9005, 108, "member", 30],
  [9006, 109, "member", 25],
  [9007, 110, "member", 20],
  [9008, 111, "member", 14],
  [9009, 112, "member", 10],
  [9010, 7, "member", 150],
  [9011, 8, "member", 100],
];

const PAST_SESSIONS: [id: number, workId: number, startDaysAgo: number, endDaysAgo: number][] = [
  [9101, 11, 200, 170],
  [9102, 18, 160, 110],
  [9103, 19, 100, 30],
];

const JOIN_REQUESTS: [id: number, userId: number, hoursAgo: number, answer: string][] = [
  [9201, 103, 2, "Qodiriyni maktabda o'qiganman, endi kattalar ko'zi bilan qayta o'qimoqchiman."],
  [9202, 102, 20, "Haftasiga bitta bosqich menga juda mos. Avval «Mehrobdan chayon»ni boshqa klubda o'qiganman."],
  [9203, 104, 72, "Do'stim tavsiya qildi. Muhokamalarda faol bo'lishga harakat qilaman."],
];

/** Adds the club room's rows to the shared store once (and again after it is reset). */
export function ensureSharedRows() {
  const db = mockDb();
  if (db.memberships.some((m) => m.id === 9001) && db.milestones.some((m) => m.id === 9301) && db.milestones.some((m) => m.id === EXTRA_MARKER)) return;
  mutateShared((d) => {
    const club = d.clubs.find((c) => c.id === 1);
    for (const [id, userId, role, joined] of EXTRA_MEMBERS) {
      if (d.memberships.some((m) => m.club_id === 1 && m.user_id === userId)) continue;
      const row: GetMembership = { id, club_id: 1, club_name: club?.name ?? null, user_id: userId, username: nameOf(userId), role, created_at: daysAgo(joined) };
      d.memberships.push(row);
    }
    for (const [id, workId, start, end] of PAST_SESSIONS) {
      if (d.sessions.some((s) => s.id === id) && d.milestones.some((m) => m.id === id + 200)) continue;
      d.sessions = d.sessions.filter((s) => s.id !== id);
      const work = seedWorks.find((w) => w.id === workId);
      const row: GetReadingSession = {
        id,
        club_id: 1,
        club_name: club?.name ?? null,
        work_id: workId,
        work_title: work?.canonical_title ?? null,
        deadline: daysAgo(end),
        status: "completed",
        created_by_id: 1,
        created_by_username: "malika",
        completed_at: daysAgo(end),
        created_at: daysAgo(start),
      };
      d.sessions.push(row);
      // One stage for the whole book, so the archive has threads to show.
      const stamp = daysAgo(start);
      d.milestones.push({
        id: id + 200,
        session_id: id,
        label: "Butun kitob",
        boundary_type: "page",
        boundary_value: seedPageCounts[workId] ?? 0,
        target_date: daysAgo(end).slice(0, 10),
        order_index: 0,
        created_at: stamp,
        updated_at: stamp,
      });
    }
    for (const [id, userId, h, answer] of JOIN_REQUESTS) {
      if (d.joinRequests.some((r) => r.id === id)) continue;
      const created = hoursAgo(h);
      const row: MockJoinRequest = {
        id,
        club_id: 1,
        club_name: club?.name ?? null,
        user_id: userId,
        username: nameOf(userId),
        status: "pending",
        expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        created_at: created,
        updated_at: created,
        answer,
      };
      d.joinRequests.push(row);
    }
    addExtraSharedRows(d);
  });
}

function thread(id: number, title: string, milestoneId: number | null, authorId: number, createdAt: string, extra: Partial<GetThread> = {}): GetThread {
  return {
    id,
    session_id: milestoneId ? 1 : null,
    milestone_id: milestoneId,
    is_general: milestoneId === null,
    title,
    created_by_id: authorId,
    created_by_username: nameOf(authorId),
    is_locked: false,
    is_pinned: false,
    created_at: createdAt,
    updated_at: createdAt,
    ...extra,
  };
}

function post(id: number, threadId: number, authorId: number, body: string, createdAt: string, extra: Partial<GetPost> = {}): GetPost {
  return {
    id,
    thread_id: threadId,
    parent_post_id: null,
    author_id: authorId,
    author_username: nameOf(authorId),
    title: "",
    body,
    is_spoiler: false,
    edited_at: null,
    deleted_at: null,
    created_at: createdAt,
    ...extra,
  };
}

function progress(id: number, sessionId: number, milestoneId: number, userId: number, finished = false): GetMilestoneProgress {
  const m = seedMilestones.find((x) => x.id === milestoneId);
  return {
    id,
    session_id: sessionId,
    milestone_id: milestoneId,
    milestone_label: m?.label ?? null,
    user_id: userId,
    username: nameOf(userId),
    is_finished: finished,
    created_at: daysAgo(10),
    updated_at: daysAgo(1),
  };
}

function rsvp(id: number, eventId: number, userId: number, response: RSVPStatus): GetEventRSVP {
  return { id, event_id: eventId, user_id: userId, username: nameOf(userId), response, created_at: daysAgo(2) };
}

function seedState(): ClubRoomState {
  const threads: GetThread[] = [
    ...seedThreads.map((t) => ({ ...t })),
    thread(6, "Kumush va Otabek: birinchi uchrashuv sahnasi", 2, 5, daysAgo(1)),
    thread(7, "Yusufbek hojining nutqi bugun ham dolzarbmi?", 2, 4, daysAgo(3)),
    thread(8, "Birinchi boblar: kirish sekinmi yoki atmosfera uchun kerakmi?", 1, 2, daysAgo(7)),
    thread(9, "Ikkinchi nikoh haqida", 3, 3, hoursAgo(9)),
    thread(10, "Yakun: kim aybdor?", 4, 2, hoursAgo(5)),
    thread(11, "Tanishaylik: Qodiriyni birinchi marta qachon o'qigansiz?", null, 1, daysAgo(14)),
    // Past reads (K-History archive): session 9101–9103, milestone 9301–9303.
    { ...thread(50, "Padarkush — birinchi o'zbek dramasi", null, 2, daysAgo(190)), session_id: 9101, milestone_id: 9301, is_general: false },
    { ...thread(51, "Otamdan qolgan dalalar: Dehqonqul taqdiri", null, 3, daysAgo(140)), session_id: 9102, milestone_id: 9302, is_general: false },
    { ...thread(52, "Yolg'iz qolgan qishloq — tilning o'zi qahramon", null, 4, daysAgo(130)), session_id: 9102, milestone_id: 9302, is_general: false },
    { ...thread(53, "Yulduzli tunlar: Bobur obrazi", null, 1, daysAgo(80)), session_id: 9103, milestone_id: 9303, is_general: false },
    { ...thread(54, "Tarix va badiiy to'qima qayerda ajraladi?", null, 5, daysAgo(60)), session_id: 9103, milestone_id: 9303, is_general: false },
  ];
  // Seed thread 2 is a week old in the design.
  const t2 = threads.find((t) => t.id === 2);
  if (t2) t2.created_at = t2.updated_at = daysAgo(7);

  const posts: GetPost[] = [
    ...seedPosts.map((p) => ({ ...p })),
    post(20, 1, 4, "Menimcha, Marg'ilon yo'li — Otabekning ichki safari ham. U shahar bilan birga o'zini ham kashf etadi.", minutesAgo(70)),
    post(21, 1, 1, "Rozi bo'laman. Qodiriy ko'chalarni xuddi xarita kabi chizadi.", minutesAgo(50), { parent_post_id: 20 }),
    post(22, 1, 101, "Karvonsaroy sahnasini ovoz chiqarib o'qib ko'ring — ritmi boshqacha.", minutesAgo(30), { edited_at: minutesAgo(20) }),
    post(23, 6, 5, "Birinchi uchrashuv juda qisqa, lekin hamma narsa shu bir necha qatorda hal bo'ladi.", daysAgo(1)),
    post(24, 6, 3, "Qodiriy his-tuyg'uni ochiq aytmaydi, faqat ishoralar bilan beradi.", hoursAgo(20)),
    post(25, 7, 4, "Yusufbek hojining nutqi ikki asr o'tsa ham eskirmagan. Siz nima deysiz?", daysAgo(3)),
    post(26, 7, 2, "Ayniqsa birlik haqidagi qismi — bugungi kun uchun ham saboq.", daysAgo(2)),
    post(27, 8, 2, "Birinchi 30 bet sekin ketdi, lekin keyin atmosfera o'z ishini qildi.", daysAgo(7)),
    post(28, 8, 6, "Men uchun kirish qismi eng yoqimlisi bo'ldi.", daysAgo(6)),
    post(29, 9, 3, "Bu qismdagi qaror meni hayron qoldirdi — Otabek boshqacha yo'l tutadi deb o'ylagandim.", hoursAgo(9)),
    post(30, 9, 2, "Menimcha, bu yerda Qodiriy jamiyat bosimini ko'rsatmoqchi.", hoursAgo(6)),
    post(31, 10, 2, "Kitob oxirida kim aybdor? Fikrlaringizni yozing.", hoursAgo(5)),
    post(32, 11, 1, "Men maktabda, 9-sinfda o'qiganman. Endi butunlay boshqa kitobdek tuyulyapti.", daysAgo(14)),
    post(33, 11, 3, "Men esa birinchi marta shu yil o'qiyapman!", daysAgo(13)),
    post(34, 11, 2, "Universitetda, adabiyot darsida. O'shanda qadriga yetmagan ekanman.", daysAgo(12)),
    post(35, 5, 4, "Keyingi kitob uchun Cho'lponning «Kecha va kunduz»ini taklif qilaman.", daysAgo(4)),
    post(36, 3, 6, "Men hali o'qib bo'lmadim, lekin sarlavhaning o'zi qiziqtirdi.", hoursAgo(1), { is_spoiler: true }),
    post(50, 50, 2, "Behbudiy bu asarni ma'rifat uchun yozgan — har bir sahna dars kabi.", daysAgo(190)),
    post(51, 51, 3, "Dehqonqulning yo'li menga juda og'ir botdi, lekin haqqoniy.", daysAgo(140)),
    post(52, 52, 4, "Tog'ay Murodning tili qo'shiqdek — ovoz chiqarib o'qish kerak.", daysAgo(130)),
    post(53, 53, 1, "Bobur bu yerda shoh emas, avvalo shoir va inson sifatida ko'rinadi.", daysAgo(80)),
    post(54, 54, 5, "Pirimqul Qodirov manbalarga juda sodiq qolgan, menimcha.", daysAgo(60)),
    post(37, 1, 5, "Bozor sahnasidagi bir detal keyingi bosqichda muhim bo'ladi — hozircha aytmayman.", minutesAgo(25), { is_spoiler: true }),
  ];

  const reactions: GetPostReaction[] = [
    { id: 1, post_id: 1, user_id: 3, username: "aziza", emoji: "❤️" },
    { id: 2, post_id: 1, user_id: 4, username: "javohir", emoji: "❤️" },
    { id: 3, post_id: 1, user_id: 1, username: "malika", emoji: "👍" },
    { id: 4, post_id: 2, user_id: 2, username: "sardor", emoji: "👍" },
    { id: 5, post_id: 4, user_id: 3, username: "aziza", emoji: "👍" },
    { id: 6, post_id: 32, user_id: 2, username: "sardor", emoji: "😂" },
  ];

  const prog: GetMilestoneProgress[] = [
    progress(1, 1, 2, 1),
    progress(2, 1, 3, 2),
    progress(3, 1, 2, 3),
    progress(4, 1, 2, 4),
    progress(5, 1, 2, 5),
    progress(6, 1, 1, 6),
    progress(7, 1, 1, 101),
    progress(8, 1, 1, 105),
    progress(9, 1, 2, 106),
    progress(10, 1, 3, 107),
    progress(11, 1, 2, 108),
    progress(12, 1, 1, 109),
    progress(13, 1, 2, 110),
    progress(14, 1, 3, 7),
    progress(15, 1, 2, 8),
    // Past sessions (history): finished readers.
    ...[1, 2, 3, 4, 5, 6, 7, 8, 101, 105].map((u, i) => ({ ...progress(100 + i, 9101, 9301, u, true), milestone_label: null })),
    ...[1, 2, 3, 4, 5, 106, 107, 108].map((u, i) => ({ ...progress(120 + i, 9102, 9302, u, true), milestone_label: null })),
    ...[1, 2, 3, 5, 7, 8, 101, 105, 106, 109, 110, 111].map((u, i) => ({ ...progress(140 + i, 9103, 9303, u, true), milestone_label: null })),
  ];

  const prompts: GetDiscussionPrompt[] = [
    { id: 1, milestone_id: 1, milestone_label: "1-bosqich", created_by_id: 1, created_by_username: "malika", text: "Birinchi boblar sizga qanday ta'sir qildi?", created_at: daysAgo(20), updated_at: daysAgo(20) },
    { id: 2, milestone_id: 2, milestone_label: "2-bosqich", created_by_id: 1, created_by_username: "malika", text: "Otabekning qarori to'g'rimidi?", created_at: daysAgo(20), updated_at: daysAgo(20) },
  ];

  const events: GetClubEvent[] = [
    ...seedEvents.map((e) => ({ ...e })),
    {
      id: 2,
      club_id: 1,
      title: "Yakuniy suhbat",
      description: "O'tkan kunlar bo'yicha yakuniy suhbat: butun kitob, spoylerlar bilan.",
      start_at: "2026-11-24T20:00:00+05:00",
      end_at: "2026-11-24T21:30:00+05:00",
      timezone: "Asia/Tashkent",
      location_text: "Google Meet",
      meeting_url: "https://meet.google.com/kyt-yak-sux",
      created_by_id: 1,
      created_by_username: "malika",
      created_at: daysAgo(6),
      updated_at: daysAgo(6),
    },
    {
      id: 3,
      club_id: 1,
      title: "Yulduzli tunlar — yakuniy suhbat",
      description: null,
      start_at: daysAgo(31),
      end_at: daysAgo(31),
      timezone: "Asia/Tashkent",
      location_text: "Kitob kafe, Toshkent",
      meeting_url: null,
      created_by_id: 1,
      created_by_username: "malika",
      created_at: daysAgo(45),
      updated_at: daysAgo(45),
    },
  ];

  const rsvps: GetEventRSVP[] = [
    rsvp(1, 1, 2, "yes"),
    rsvp(2, 1, 3, "yes"),
    rsvp(3, 1, 5, "yes"),
    rsvp(4, 1, 4, "maybe"),
    ...[101, 105, 106, 107, 108, 109, 110, 111, 7].map((u, i) => rsvp(10 + i, 1, u, "yes")),
    ...[112, 8, 6].map((u, i) => rsvp(30 + i, 1, u, "maybe")),
  ];

  const nominations: PollNomination[] = [
    ...seedCandidates.map<PollNomination>((c, i) => ({
      id: i + 1,
      poll_id: c.poll_id,
      work_id: c.work_id,
      work_title: c.work_title,
      nominated_by_id: [1, 2, 3][i] ?? 1,
      nominated_by_username: nameOf([1, 2, 3][i] ?? 1),
      status: "approved",
      candidate_id: c.id,
      created_at: daysAgo(3),
    })),
    {
      id: 4,
      poll_id: 1,
      work_id: 18,
      work_title: "Otamdan qolgan dalalar",
      nominated_by_id: 4,
      nominated_by_username: "javohir",
      status: "pending",
      candidate_id: null,
      created_at: hoursAgo(6),
    },
  ];

  const extra = extraRoomRows();

  return {
    threads: [...threads, ...extra.threads],
    posts: [...posts, ...extra.posts],
    reactions,
    progress: [...prog, ...extra.progress],
    prompts,
    events: [...events, ...extra.events],
    rsvps: [...rsvps, ...extra.rsvps],
    reminders: { "1:1": 60 },
    polls: [
      ...seedPolls.map((p) => ({ ...p })),
      {
        id: 2,
        club_id: 1,
        club_name: "Qodiriy davrasi",
        created_by_id: 1,
        created_by_username: "malika",
        closes_at: daysAgo(35),
        status: "closed",
        created_at: daysAgo(45),
        updated_at: daysAgo(35),
      },
      ...extra.polls,
    ],
    pollDetails: {
      1: {
        title: "Keyingi kitobni tanlaymiz",
        description: "O'tkan kunlar tugagach klub nima o'qiydi? Har kim bitta ovoz beradi — ovozni tugashigacha o'zgartirsa bo'ladi.",
      },
      2: { title: "Kuzgi kitob", description: null },
      ...extra.pollDetails,
    },
    candidates: [
      ...seedCandidates.map((c) => ({ ...c })),
      { id: 4, poll_id: 2, work_id: 1, work_title: "O'tkan kunlar" },
      { id: 5, poll_id: 2, work_id: 9, work_title: "Ufq" },
      ...extra.candidates,
    ],
    votes: [...seedVotes.map((v) => ({ ...v })), ...extra.votes],
    nominations: [...nominations, ...extra.nominations],
    settings: {},
    notify: {},
    blocked: [{ id: 1, user_id: 113, username: "kitob_sotaman", club_id: 1, club_name: "Qodiriy davrasi" }],
    complaints: [
      {
        id: 1,
        reporter_id: 3,
        reporter_username: "aziza",
        object_type: "post",
        object_id: 37,
        category: "other",
        comment: "Spoyler belgisiz keyingi bosqich haqida yozilgan edi.",
        status: "pending",
        is_escalated: false,
        resolved_by_id: null,
        resolved_by_username: null,
        created_at: hoursAgo(3),
        resolved_at: null,
      },
      {
        id: 2,
        reporter_id: 2,
        reporter_username: "sardor",
        object_type: "user",
        object_id: 113,
        category: "spam",
        comment: "Muhokamalarga reklama havolalarini tashlayapti.",
        status: "reviewed",
        is_escalated: true,
        resolved_by_id: null,
        resolved_by_username: null,
        created_at: daysAgo(31),
        resolved_at: null,
      },
    ],
    nextId: 10_000,
  };
}

let cache: ClubRoomState | null = null;

export function roomDb(): ClubRoomState {
  if (cache) return cache;
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as ClubRoomState) : seedState();
  } catch {
    cache = seedState();
  }
  ensureSharedRows();
  return cache;
}

export function roomMutate<T>(fn: (db: ClubRoomState) => T): T {
  const db = roomDb();
  const result = fn(db);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage unavailable */
  }
  return result;
}

export function roomNextId(db: ClubRoomState): number {
  db.nextId += 1;
  return db.nextId;
}
