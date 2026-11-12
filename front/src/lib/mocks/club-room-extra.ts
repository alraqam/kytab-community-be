/**
 * Extra mock clubs for the club room, one per role of the current user (Malika):
 * - 3 "Tungi fantastika": member (Solaris, she is on stage 2 of 4)
 * - 8 "Jadidlar asarlari": moderator (Padarkush, stage 1 of 3)
 * - 13 "Yosh kitobxonlar": public, not a member (Yer dengizi sehrgari) — full data once she joins
 * Club 1 "Qodiriy davrasi" (owner) lives in club-room-store.ts.
 */
import type {
  GetClubEvent,
  GetEventRSVP,
  GetMembership,
  GetMilestone,
  GetMilestoneProgress,
  GetPollCandidate,
  GetPollVote,
  GetPost,
  GetReadingSession,
  GetThread,
  GetVotingPoll,
  MemberRole,
  PollNomination,
} from "@/lib/api/types";
import type { MockState } from "./db";
import { seedClubs, seedPageCounts, seedUsers, seedWorks } from "./seed";

const extraNames: Record<number, string> = {
  101: "otabek.z",
  102: "nilu.s",
  103: "dilshod.m",
  104: "bekzod.y",
  105: "shahnoza",
  106: "jasur.b",
  107: "madina.o",
  108: "ulugbek",
  109: "zarina",
  110: "sherzod",
  111: "gulnora",
  112: "akmal.r",
};
const nameOf = (id: number) => seedUsers.find((u) => u.id === id)?.username ?? extraNames[id] ?? null;

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const hoursAgo = (h: number) => minutesAgo(h * 60);
const daysAgo = (d: number) => minutesAgo(d * 1440);
const dateIn = (d: number) => daysAgo(-d).slice(0, 10);

interface ClubPlan {
  clubId: number;
  sessionId: number;
  workId: number;
  ownerId: number;
  startedDaysAgo: number;
  /** [milestone id, days from today for its target date] */
  stages: [number, number][];
  members: [id: number, userId: number, role: MemberRole][];
}

const PLANS: ClubPlan[] = [
  {
    clubId: 3,
    sessionId: 9601,
    workId: 3,
    ownerId: 4,
    startedDaysAgo: 18,
    stages: [
      [9611, -11],
      [9612, -4],
      [9613, 3],
      [9614, 10],
    ],
    members: [
      [9401, 4, "club_owner"],
      [9402, 6, "club_moderator"],
      [9403, 2, "member"],
      [9404, 5, "member"],
      [9405, 102, "member"],
      [9406, 104, "member"],
      [9407, 109, "member"],
    ],
  },
  {
    clubId: 8,
    sessionId: 9602,
    workId: 11,
    ownerId: 2,
    startedDaysAgo: 6,
    stages: [
      [9621, 1],
      [9622, 8],
      [9623, 15],
    ],
    members: [
      [9411, 2, "club_owner"],
      [9412, 1, "club_moderator"],
      [9413, 3, "member"],
      [9414, 7, "member"],
      [9415, 103, "member"],
      [9416, 106, "member"],
      [9417, 111, "member"],
    ],
  },
  {
    clubId: 13,
    sessionId: 9603,
    workId: 16,
    ownerId: 4,
    startedDaysAgo: 12,
    stages: [
      [9631, -5],
      [9632, 2],
      [9633, 9],
      [9634, 16],
    ],
    members: [
      [9421, 4, "club_owner"],
      [9422, 8, "club_moderator"],
      [9423, 101, "member"],
      [9424, 105, "member"],
      [9425, 107, "member"],
      [9426, 110, "member"],
      [9427, 112, "member"],
    ],
  },
];

function stageMilestones(plan: ClubPlan): GetMilestone[] {
  const pages = seedPageCounts[plan.workId] ?? 0;
  const n = plan.stages.length;
  const stamp = daysAgo(plan.startedDaysAgo);
  return plan.stages.map(([id, inDays], i) => ({
    id,
    session_id: plan.sessionId,
    label: `${i + 1}-bosqich`,
    boundary_type: "page",
    boundary_value: i === n - 1 ? pages : Math.round((pages * (i + 1)) / n),
    target_date: dateIn(inDays),
    order_index: i,
    created_at: stamp,
    updated_at: stamp,
  }));
}

/** Marker row: present once the extra clubs were added to the shared store. */
export const EXTRA_MARKER = 9611;

/** Adds memberships, sessions and milestones of the extra clubs to the shared store. */
export function addExtraSharedRows(d: MockState) {
  for (const plan of PLANS) {
    const club = seedClubs.find((c) => c.id === plan.clubId);
    const work = seedWorks.find((w) => w.id === plan.workId);
    for (const [id, userId, role] of plan.members) {
      const existing = d.memberships.find((m) => m.club_id === plan.clubId && m.user_id === userId);
      if (existing) {
        existing.role = role;
        continue;
      }
      const row: GetMembership = {
        id,
        club_id: plan.clubId,
        club_name: club?.name ?? null,
        user_id: userId,
        username: nameOf(userId),
        role,
        created_at: daysAgo(30 + (id % 10) * 7),
      };
      d.memberships.push(row);
    }
    if (!d.sessions.some((s) => s.id === plan.sessionId)) {
      const last = plan.stages[plan.stages.length - 1][1];
      const session: GetReadingSession = {
        id: plan.sessionId,
        club_id: plan.clubId,
        club_name: club?.name ?? null,
        work_id: plan.workId,
        work_title: work?.canonical_title ?? null,
        deadline: `${dateIn(last)}T20:00:00+05:00`,
        status: "active",
        created_by_id: plan.ownerId,
        created_by_username: nameOf(plan.ownerId),
        completed_at: null,
        created_at: daysAgo(plan.startedDaysAgo),
      };
      d.sessions.push(session);
    }
    const ids = new Set(d.milestones.map((m) => m.id));
    d.milestones.push(...stageMilestones(plan).filter((m) => !ids.has(m.id)));
  }
}

/* ---------- club room rows ---------- */

function thread(id: number, sessionId: number | null, milestoneId: number | null, title: string, authorId: number, createdAt: string, clubId?: number): GetThread {
  const t: GetThread & { club_id?: number } = {
    id,
    session_id: sessionId,
    milestone_id: milestoneId,
    is_general: milestoneId === null,
    title,
    created_by_id: authorId,
    created_by_username: nameOf(authorId),
    is_locked: false,
    is_pinned: false,
    created_at: createdAt,
    updated_at: createdAt,
  };
  if (milestoneId === null) t.club_id = clubId;
  return t;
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

function progressRows(startId: number, sessionId: number, labels: Record<number, string>, rows: [userId: number, milestoneId: number][]): GetMilestoneProgress[] {
  return rows.map(([userId, milestoneId], i) => ({
    id: startId + i,
    session_id: sessionId,
    milestone_id: milestoneId,
    milestone_label: labels[milestoneId] ?? null,
    user_id: userId,
    username: nameOf(userId),
    is_finished: false,
    created_at: daysAgo(10),
    updated_at: daysAgo(1),
  }));
}

const labelsOf = (plan: ClubPlan) => Object.fromEntries(plan.stages.map(([id], i) => [id, `${i + 1}-bosqich`]));

function event(id: number, clubId: number, title: string, description: string | null, inDays: number, location: string, url: string | null, by: number): GetClubEvent {
  const start = new Date(Date.now() + inDays * 86_400_000);
  start.setHours(19, 0, 0, 0);
  const end = new Date(start.getTime() + 90 * 60_000);
  return {
    id,
    club_id: clubId,
    title,
    description,
    start_at: start.toISOString(),
    end_at: end.toISOString(),
    timezone: "Asia/Tashkent",
    location_text: location,
    meeting_url: url,
    created_by_id: by,
    created_by_username: nameOf(by),
    created_at: daysAgo(4),
    updated_at: daysAgo(4),
  };
}

export interface ExtraRoomRows {
  threads: GetThread[];
  posts: GetPost[];
  progress: GetMilestoneProgress[];
  events: GetClubEvent[];
  rsvps: GetEventRSVP[];
  polls: GetVotingPoll[];
  pollDetails: Record<number, { title: string; description: string | null }>;
  candidates: GetPollCandidate[];
  votes: GetPollVote[];
  nominations: PollNomination[];
}

export function extraRoomRows(): ExtraRoomRows {
  const [fan, jad, yosh] = PLANS;

  const threads: GetThread[] = [
    // Tungi fantastika · Solaris
    thread(201, 9601, 9611, "Okean — sayyora yoki ong?", 4, daysAgo(10)),
    thread(202, 9601, 9611, "Kelvinning stansiyaga kelishi: qo'rqinchli boshlanish", 6, daysAgo(9)),
    thread(203, 9601, 9612, "Hari kim? Birinchi taassurotlar", 2, daysAgo(3)),
    thread(204, 9601, 9612, "Solaristika kutubxonasi boblari zerikarlimi?", 5, hoursAgo(20)),
    thread(205, 9601, 9613, "Snaut va Sartorius: kim nimani yashiryapti?", 4, hoursAgo(6)),
    thread(206, 9601, null, "Lem yoki Tarkovskiy filmi — qaysi biri avval?", 6, daysAgo(15), 3),
    // Jadidlar asarlari · Padarkush
    thread(211, 9602, 9621, "Behbudiy nega drama janrini tanlagan?", 2, daysAgo(4)),
    thread(212, 9602, 9621, "Boyning o'g'li Toshmurod: tarbiya kimning aybi?", 3, hoursAgo(30)),
    thread(213, 9602, 9622, "Ziyoli obrazi va uning nutqi", 7, hoursAgo(10)),
    thread(214, 9602, null, "Keyingi jadid asari: takliflar", 1, daysAgo(5), 8),
    // Yosh kitobxonlar · Yer dengizi sehrgari
    thread(221, 9603, 9631, "Ged va ism kuchi: sehr qoidalari", 4, daysAgo(8)),
    thread(222, 9603, 9631, "Roke orolidagi maktab — Hogvartsdan farqi", 101, daysAgo(6)),
    thread(223, 9603, 9632, "Soya bilan birinchi to'qnashuv", 8, hoursAgo(14)),
    thread(224, 9603, null, "Tanishuv: qaysi fentezi sizni kitobxon qilgan?", 4, daysAgo(12), 13),
  ];
  threads.find((t) => t.id === 201)!.is_pinned = true;
  threads.find((t) => t.id === 214)!.is_pinned = true;

  const posts: GetPost[] = [
    post(201, 201, 4, "Lem okeanni tushuntirmaydi — u bizga faqat odamlarning uni tushunishga urinishini ko'rsatadi. Sizningcha, okeanning ongi bormi?", daysAgo(10)),
    post(202, 201, 1, "Menimcha, bor, lekin u biz o'ylagandek emas. Aloqa qilishning o'zi savol ostida.", daysAgo(9), { parent_post_id: 201 }),
    post(203, 201, 102, "Okean — oyna. U odamlarga o'zlarini ko'rsatadi.", daysAgo(8)),
    post(204, 202, 6, "Stansiyadagi tartibsizlik va qon izlari — klassik qo'rqinchli film boshlanishi.", daysAgo(9)),
    post(205, 202, 5, "Kelvinning yolg'izligi birinchi sahifadanoq seziladi.", daysAgo(8)),
    post(206, 203, 2, "Hari paydo bo'lgan sahna meni hayratda qoldirdi. Lem buni qanchalik sokin yozgan!", daysAgo(3)),
    post(207, 203, 1, "Kelvinning birinchi reaksiyasi — eng insoniy va eng dahshatli qaror.", daysAgo(2), { is_spoiler: true }),
    post(208, 203, 109, "Hari o'zi kimligini bilmasligi — eng og'riqli qism.", hoursAgo(30)),
    post(209, 204, 5, "Ochig'i, kutubxona boblarini tez o'qib o'tdim. Lekin keyin tushundimki, ular kitobning yuragi.", hoursAgo(20)),
    post(210, 204, 104, "Bu boblar ilm-fanning chegarasini ko'rsatadi — yuz yillik tadqiqot, natija yo'q.", hoursAgo(12)),
    post(211, 205, 4, "Snaut nimanidir bilib turgandek. Sartorius esa qo'rquvini ilm bilan yashiradi.", hoursAgo(6)),
    post(212, 206, 6, "Men avval filmni ko'rganman, keyin kitobni o'qiyapman. Butunlay boshqa asar!", daysAgo(15)),
    post(213, 206, 2, "Lemning o'zi filmni yoqtirmagan ekan — qiziq fakt.", daysAgo(14)),

    post(221, 211, 2, "1911-yil, birinchi o'zbek dramasi. Behbudiy teatrni ma'rifat minbari deb bilgan.", daysAgo(4)),
    post(222, 211, 1, "Sahnada ko'rsatish o'qishdan kuchliroq ta'sir qiladi — savodsiz tomoshabin uchun ayniqsa.", daysAgo(3), { parent_post_id: 221 }),
    post(223, 211, 103, "Asar qisqa, lekin har bir replikada g'oya bor.", daysAgo(3)),
    post(224, 212, 3, "Boy o'g'lini o'qitishni xohlamaydi — fojia shu yerdan boshlanadi.", hoursAgo(30)),
    post(225, 212, 106, "Toshmurod jamiyat mahsuli. Uni yolg'iz ayblab bo'lmaydi.", hoursAgo(26)),
    post(226, 213, 7, "Ziyolining monologi — bu Behbudiyning o'z ovozi.", hoursAgo(10)),
    post(227, 214, 1, "Padarkushdan keyin nima o'qiymiz? Fitrat, Cho'lpon yoki Avloniy — takliflaringizni yozing.", daysAgo(5)),
    post(228, 214, 111, "Fitratning «Abulfayzxon»ini taklif qilaman.", daysAgo(4)),

    post(231, 221, 4, "Haqiqiy ismni bilish — uning ustidan hokimlik. Le Guin sehrni til bilan bog'laydi.", daysAgo(8)),
    post(232, 221, 105, "Shuning uchun Ged o'z ismini hech kimga aytmaydi. Juda chiroyli g'oya.", daysAgo(7)),
    post(233, 222, 101, "Roke maktabida sehr — mas'uliyat. Hogvartsda esa ko'proq sarguzasht.", daysAgo(6)),
    post(234, 222, 112, "Le Guin 1968-yilda yozgan — Roulingdan ancha oldin!", daysAgo(5)),
    post(235, 223, 8, "Soya chiqqan sahna — butun kitobdagi eng qo'rqinchli joy.", hoursAgo(14), { is_spoiler: true }),
    post(236, 224, 4, "Men uchun — «Hobbit». 12 yoshimda o'qiganman.", daysAgo(12)),
    post(237, 224, 107, "Menda «Narniya xronikalari» bo'lgan.", daysAgo(11)),
  ];

  const progress: GetMilestoneProgress[] = [
    ...progressRows(300, 9601, labelsOf(fan), [
      [1, 9612],
      [4, 9613],
      [6, 9613],
      [2, 9612],
      [5, 9612],
      [102, 9611],
      [104, 9612],
      [109, 9611],
    ]),
    ...progressRows(320, 9602, labelsOf(jad), [
      [1, 9621],
      [2, 9622],
      [3, 9621],
      [7, 9622],
      [103, 9621],
      [106, 9621],
    ]),
    ...progressRows(340, 9603, labelsOf(yosh), [
      [4, 9632],
      [8, 9632],
      [101, 9631],
      [105, 9631],
      [107, 9632],
      [110, 9631],
    ]),
  ];

  const events: GetClubEvent[] = [
    event(
      21,
      3,
      "Solaris: o'rta nuqta suhbati",
      "Kitobning birinchi yarmi bo'yicha onlayn suhbat. 2-bosqichdan keyingi spoylerlarsiz.",
      4,
      "Zoom",
      "https://zoom.us/j/555000111",
      4,
    ),
    event(
      22,
      8,
      "Padarkush sahnalashtiramiz",
      "Asardan parchalarni rollarga bo'lib o'qiymiz. Kim qaysi rolni o'qishini muhokamalarda kelishamiz.",
      6,
      "Jadidlar muzeyi, Samarqand",
      null,
      2,
    ),
    event(23, 13, "Yosh kitobxonlar oflayn uchrashuvi", "Kitob kafe, choy va fentezi haqida suhbat.", 9, "Kitob kafe, Toshkent", null, 4),
  ];

  const rsvps: GetEventRSVP[] = [
    ...[1, 2, 5, 6, 102].map((u, i) => ({
      id: 400 + i,
      event_id: 21,
      user_id: u,
      username: nameOf(u),
      response: "yes" as const,
      created_at: daysAgo(2),
    })),
    ...[3, 7, 103].map((u, i) => ({
      id: 410 + i,
      event_id: 22,
      user_id: u,
      username: nameOf(u),
      response: "yes" as const,
      created_at: daysAgo(2),
    })),
    {
      id: 413,
      event_id: 22,
      user_id: 106,
      username: nameOf(106),
      response: "maybe",
      created_at: daysAgo(1),
    },
    ...[8, 101, 105, 107].map((u, i) => ({
      id: 420 + i,
      event_id: 23,
      user_id: u,
      username: nameOf(u),
      response: "yes" as const,
      created_at: daysAgo(2),
    })),
  ];

  const polls: GetVotingPoll[] = [
    {
      id: 21,
      club_id: 3,
      club_name: "Tungi fantastika",
      created_by_id: 4,
      created_by_username: "javohir",
      closes_at: daysAgo(-5),
      status: "active",
      created_at: daysAgo(2),
      updated_at: daysAgo(2),
    },
    {
      id: 22,
      club_id: 13,
      club_name: "Yosh kitobxonlar",
      created_by_id: 4,
      created_by_username: "javohir",
      closes_at: daysAgo(-3),
      status: "active",
      created_at: daysAgo(1),
      updated_at: daysAgo(1),
    },
  ];

  const pollDetails = {
    21: {
      title: "Solaris'dan keyin nima o'qiymiz?",
      description: "Ilmiy fantastika klassikasidan bittasini tanlaymiz.",
    },
    22: { title: "Dekabr kitobi", description: null },
  };

  const candidates: GetPollCandidate[] = [
    {
      id: 21,
      poll_id: 21,
      work_id: 5,
      work_title: seedWorks.find((w) => w.id === 5)?.canonical_title ?? null,
    },
    {
      id: 22,
      poll_id: 21,
      work_id: 20,
      work_title: seedWorks.find((w) => w.id === 20)?.canonical_title ?? null,
    },
    {
      id: 23,
      poll_id: 22,
      work_id: 13,
      work_title: seedWorks.find((w) => w.id === 13)?.canonical_title ?? null,
    },
    {
      id: 24,
      poll_id: 22,
      work_id: 21,
      work_title: seedWorks.find((w) => w.id === 21)?.canonical_title ?? null,
    },
  ];

  const votes: GetPollVote[] = [
    ...[
      [2, 21],
      [6, 21],
      [5, 22],
      [102, 21],
    ].map(([u, c], i) => ({
      id: 500 + i,
      poll_id: 21,
      candidate_id: c,
      user_id: u,
      username: nameOf(u),
      created_at: daysAgo(1),
      updated_at: daysAgo(1),
    })),
    ...[
      [8, 23],
      [101, 24],
      [105, 23],
    ].map(([u, c], i) => ({
      id: 510 + i,
      poll_id: 22,
      candidate_id: c,
      user_id: u,
      username: nameOf(u),
      created_at: daysAgo(1),
      updated_at: daysAgo(1),
    })),
  ];

  const nominations: PollNomination[] = candidates.map((c, i) => ({
    id: 600 + i,
    poll_id: c.poll_id,
    work_id: c.work_id,
    work_title: c.work_title,
    nominated_by_id: c.poll_id === 21 ? 4 : 8,
    nominated_by_username: nameOf(c.poll_id === 21 ? 4 : 8),
    status: "approved",
    candidate_id: c.id,
    created_at: daysAgo(2),
  }));

  return {
    threads,
    posts,
    progress,
    events,
    rsvps,
    polls,
    pollDetails,
    candidates,
    votes,
    nominations,
  };
}
