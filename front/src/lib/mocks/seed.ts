/**
 * Mock seed based on Kytab-Davra-Round-4.pdf.
 * Activity timestamps are relative to "now" so "2 soat oldin" stays true;
 * the reading schedule uses fixed dates from the design (27-okt … 17-noy).
 */
import type {
  AuthUser,
  FeedItem,
  GetAuthor,
  GetClub,
  GetClubEvent,
  GetGenre,
  GetMembership,
  GetMilestone,
  GetNotification,
  GetPollCandidate,
  GetPollVote,
  GetPost,
  GetProfile,
  GetReadingSession,
  GetThread,
  GetVotingPoll,
  GetWork,
  MemberRole,
} from "@/lib/api/types";

const now = () => Date.now();
const minutesAgo = (m: number) => new Date(now() - m * 60_000).toISOString();
const hoursAgo = (h: number) => minutesAgo(h * 60);
const daysAgo = (d: number) => minutesAgo(d * 1440);
const STAMP = "2026-09-01T09:00:00+05:00";

/* ---------- users ---------- */

type SeedUser = { id: number; username: string; fullname: string; role?: AuthUser["role"]; bio?: string };

export const seedUsers: SeedUser[] = [
  { id: 1, username: "malika", fullname: "Malika A.", bio: "Klassika va zamonaviy o'zbek nasri. Kechqurun choy bilan o'qiyman." },
  { id: 2, username: "sardor", fullname: "Sardor T." },
  { id: 3, username: "aziza", fullname: "Aziza N." },
  { id: 4, username: "javohir", fullname: "Javohir R." },
  { id: 5, username: "kamola", fullname: "Kamola R." },
  { id: 6, username: "nodir", fullname: "Nodir S." },
  { id: 7, username: "dilnoza", fullname: "Dilnoza K." },
  { id: 8, username: "bekzod", fullname: "Bekzod M." },
];

export function seedProfile(id: number): GetProfile {
  const u = seedUsers.find((x) => x.id === id) ?? seedUsers[0];
  return {
    user_id: u.id,
    username: u.username,
    fullname: u.fullname,
    bio: u.bio ?? null,
    avatar: null,
    favorite_genres: ["Klassika", "O'zbek adabiyoti"],
    links: [],
    visibility: "public",
    created_at: "2026-03-14T10:00:00+05:00",
  };
}

/* ---------- catalog ---------- */

export const seedGenres: GetGenre[] = [
  { id: 1, name: "Badiiy", slug: "badiiy" },
  { id: 2, name: "Klassika", slug: "klassika" },
  { id: 3, name: "Fantastika", slug: "fantastika" },
  { id: 4, name: "She'riyat", slug: "sheriyat" },
  { id: 5, name: "O'zbek adabiyoti", slug: "ozbek-adabiyoti" },
  { id: 6, name: "Roman", slug: "roman" },
  { id: 7, name: "Tarix", slug: "tarix" },
  { id: 8, name: "Non-fikshn", slug: "non-fikshn" },
  { id: 9, name: "Detektiv", slug: "detektiv" },
];

const g = (...ids: number[]) => seedGenres.filter((x) => ids.includes(x.id));

export const seedAuthors: GetAuthor[] = [
  { id: 1, name: "Abdulla Qodiriy", bio: null, photo_url: null },
  { id: 2, name: "Mixail Bulgakov", bio: null, photo_url: null },
  { id: 3, name: "Stanisław Lem", bio: null, photo_url: null },
  { id: 4, name: "Alisher Navoiy", bio: null, photo_url: null },
  { id: 5, name: "Strugatskiy aka-uka", bio: null, photo_url: null },
  { id: 6, name: "George Eliot", bio: null, photo_url: null },
  { id: 7, name: "Cho'lpon", bio: null, photo_url: null },
  { id: 8, name: "Abdulla Qahhor", bio: null, photo_url: null },
  { id: 9, name: "Oybek", bio: null, photo_url: null },
  { id: 10, name: "Mahmudxo'ja Behbudiy", bio: null, photo_url: null },
  { id: 11, name: "Fyodor Dostoyevskiy", bio: null, photo_url: null },
  { id: 12, name: "Erkin Vohidov", bio: null, photo_url: null },
  { id: 13, name: "Agatha Christie", bio: null, photo_url: null },
  { id: 14, name: "Yuval Noah Harari", bio: null, photo_url: null },
  { id: 15, name: "Ursula K. Le Guin", bio: null, photo_url: null },
  { id: 16, name: "Lev Tolstoy", bio: null, photo_url: null },
  { id: 17, name: "Tog'ay Murod", bio: null, photo_url: null },
  { id: 18, name: "Pirimqul Qodirov", bio: null, photo_url: null },
  { id: 19, name: "Jane Austen", bio: null, photo_url: null },
  { id: 20, name: "Gabriel García Márquez", bio: null, photo_url: null },
  // Phase 6 (library): authors of the K-Books / K-Shelf books.
  { id: 21, name: "G'afur G'ulom", bio: null, photo_url: null },
  { id: 22, name: "Frank Herbert", bio: null, photo_url: null },
  { id: 23, name: "O'tkir Hoshimov", bio: null, photo_url: null },
  { id: 24, name: "Chingiz Aytmatov", bio: null, photo_url: null },
  { id: 25, name: "George Orwell", bio: null, photo_url: null },
  { id: 26, name: "Antoine de Saint-Exupéry", bio: null, photo_url: null },
  { id: 27, name: "Paulo Coelho", bio: null, photo_url: null },
  { id: 28, name: "Xudoyberdi To'xtaboyev", bio: null, photo_url: null },
  { id: 29, name: "Said Ahmad", bio: null, photo_url: null },
];

const a = (...ids: number[]) => seedAuthors.filter((x) => ids.includes(x.id));

function work(id: number, title: string, authorIds: number[], genreIds: number[], lang: string, description: string | null = null): GetWork {
  return {
    id,
    canonical_title: title,
    description,
    primary_language: lang,
    cover_url: null,
    authors: a(...authorIds),
    genres: g(...genreIds),
    series: [],
    created_at: STAMP,
    updated_at: STAMP,
  };
}

export const seedWorks: GetWork[] = [
  work(1, "O'tkan kunlar", [1], [2, 5, 6], "uz", "O'zbek adabiyotidagi birinchi roman: Otabek va Kumushning muhabbati, XIX asr Turkistoni fonida."),
  work(2, "Мастер и Маргарита", [2], [2, 6], "ru"),
  work(3, "Solaris", [3], [3], "pl"),
  work(4, "Hayrat ul-abror", [4], [2, 4, 5], "uz"),
  work(5, "Пикник на обочине", [5], [3], "ru"),
  work(6, "Middlemarch", [6], [2, 6], "en"),
  work(7, "Kecha va kunduz", [7], [2, 5, 6], "uz"),
  work(8, "Sarob", [8], [5, 6], "uz"),
  work(9, "Ufq", [9], [5, 6], "uz"),
  work(10, "Farhod va Shirin", [4], [2, 4, 5], "uz"),
  work(11, "Padarkush", [10], [2, 5], "uz"),
  work(12, "Jinoyat va jazo", [11], [2, 6], "ru"),
  work(13, "Tanlangan she'rlar", [12], [4, 5], "uz"),
  work(14, "Sharqiy ekspressdagi qotillik", [13], [9], "en"),
  work(15, "Sapiens", [14], [8, 7], "en"),
  work(16, "Yer dengizi sehrgari", [15], [3], "en"),
  work(17, "Anna Karenina", [16], [2, 6], "ru"),
  work(18, "Otamdan qolgan dalalar", [17], [5, 6], "uz"),
  work(19, "Yulduzli tunlar", [18], [5, 6, 7], "uz"),
  work(20, "Pride and Prejudice", [19], [2, 6], "en"),
  work(21, "Yolg'izlikning yuz yili", [20], [1, 6], "es"),
  // Phase 6 (library)
  work(22, "Shum bola", [21], [5, 1], "uz", "Toshkent ko'chalarida sarson bola sarguzashtlari: kulgili va achchiq qissa."),
  work(23, "Dune", [22], [3], "en", "Arrakis cho'li, ziravor va Atreides xonadoni taqdiri haqidagi epik fantastika."),
  work(24, "Ikki eshik orasi", [23], [5, 6], "uz", "Urush va undan keyingi yillarda bir mahalla odamlarining taqdiri."),
  work(25, "Ota", [23], [5, 1], "uz"),
  work(26, "Mehrobdan chayon", [1], [2, 5, 6], "uz", "Anvar va Ra'no muhabbati, Qo'qon xonligi saroyidagi fitnalar fonida."),
  work(27, "Dunyoning ishlari", [23], [5, 1], "uz", "Ona haqidagi hikoyalar turkumi."),
  work(28, "Layli va Majnun", [4], [2, 4, 5], "uz"),
  work(29, "Sab'ai sayyor", [4], [2, 4, 5], "uz"),
  work(30, "Saddi Iskandariy", [4], [2, 4, 5], "uz"),
  work(31, "Atuan maqbaralari", [15], [3], "en"),
  work(32, "Eng uzoq sohil", [15], [3], "en"),
  work(33, "Asrga tatigulik kun", [24], [2, 6], "ru"),
  work(34, "Oq kema", [24], [2, 6], "ru"),
  work(35, "1984", [25], [3, 6], "en"),
  work(36, "Kichkina shahzoda", [26], [1], "fr"),
  work(37, "Alkimyogar", [27], [1, 6], "pt"),
  work(38, "Sariq devni minib", [28], [5, 1], "uz"),
  work(39, "Dyuna masihi", [22], [3], "en"),
  work(40, "Jimjitlik", [29], [5, 6], "uz"),
];

/** Series and their reading order (phase 6). [pending backend: GetWork.series has no position] */
export const seedSeries: { id: number; name: string; workIds: number[] }[] = [
  { id: 1, name: "Xamsa", workIds: [4, 10, 28, 29, 30] },
  { id: 2, name: "Yer dengizi", workIds: [16, 31, 32] },
  { id: 3, name: "Dyuna", workIds: [23, 39] },
];
for (const s of seedSeries) {
  for (const id of s.workIds) seedWorks.find((w) => w.id === id)?.series.push({ id: s.id, name: s.name });
}

/** Page counts by work (from the primary edition). */
export const seedPageCounts: Record<number, number> = {
  1: 368, 2: 480, 3: 224, 4: 160, 5: 192, 6: 880, 7: 304, 8: 416, 9: 512, 10: 240, 11: 96, 12: 608,
  13: 280, 14: 256, 15: 512, 16: 208, 17: 864, 18: 400, 19: 448, 20: 432, 21: 448,
  22: 176, 23: 688, 24: 640, 25: 224, 26: 320, 27: 192, 28: 312, 29: 288, 30: 336, 31: 192,
  32: 256, 33: 432, 34: 160, 35: 328, 36: 96, 37: 208, 38: 240, 39: 336, 40: 384,
};

/* ---------- clubs ---------- */

function club(
  id: number,
  name: string,
  type: GetClub["club_type"],
  members: number,
  language: string,
  genreIds: number[],
  description: string,
  ownerId = 1,
): GetClub {
  const owner = seedUsers.find((u) => u.id === ownerId)!;
  return {
    id,
    name,
    description,
    club_type: type,
    cover: null,
    language,
    owner_id: ownerId,
    owner_username: owner.username,
    genres: g(...genreIds),
    is_archived: false,
    member_cap: 200,
    member_count: members,
    created_at: "2026-06-02T10:00:00+05:00",
  };
}

/**
 * Mock-only club data the backend does not have yet (pending backend):
 * language codes, current book, weekly activity, card tone, join question.
 */
export interface SeedClubExtra {
  languages: string[];
  workId: number | null;
  activeThisWeek: boolean;
  /** Higher = more discussion (sort "Eng faol"). */
  activity: number;
  tone: number;
  joinQuestion: string | null;
}

type ClubRow = [
  id: number,
  name: string,
  type: GetClub["club_type"],
  members: number,
  language: string,
  genreIds: number[],
  description: string,
  ownerId: number,
  extra: SeedClubExtra,
  createdDaysAgo: number,
];

const x = (languages: string[], workId: number | null, activeThisWeek: boolean, activity: number, tone: number, joinQuestion: string | null = null): SeedClubExtra => ({
  languages,
  workId,
  activeThisWeek,
  activity,
  tone,
  joinQuestion,
});

const clubRows: ClubRow[] = [
  [1, "Qodiriy davrasi", "public", 41, "O'zbekcha", [2, 5], "O'zbek adabiyoti klassikasini birga o'qiymiz. Haftasiga bitta bosqich, shoshilmasdan va spoylersiz.", 1, x(["uz"], 1, true, 92, 1), 160],
  [2, "Patriarx hovuzi", "private", 24, "Rus, O'zbek", [2, 6], "Rus klassikasini asl tilida va tarjimada o'qiymiz. Har oy bitta kitob, oy oxirida jonli suhbat.", 2, x(["ru", "uz"], 2, true, 64, 2, "Bulgakovning qaysi asarini o'qigansiz va nimasi yoqqan?"), 120],
  [3, "Tungi fantastika", "public", 112, "O'zbek, Ingliz", [3], "Ilmiy fantastika ixlosmandlari uchun kechki davra.", 4, x(["uz", "en"], 3, true, 88, 4), 300],
  [4, "Navoiy o'qishlari", "public", 27, "O'zbekcha", [4, 5, 2], "Navoiy merosini sharhlar bilan o'qiymiz.", 3, x(["uz"], 4, false, 30, 3), 90],
  [5, "Стругацкие по вечерам", "private", 63, "Rus", [3], "Strugatskiylar asarlari, har kecha bir bob.", 6, x(["ru"], 5, true, 71, 5, "Strugatskiylarning sevimli asaringiz qaysi?"), 210],
  [6, "English Classics Club", "private", 18, "Ingliz", [2, 6], "Victorian novels, slowly and together.", 7, x(["en"], 6, false, 22, 6, "Which classic made you love reading?"), 75],
  [7, "Xamsa davrasi", "private", 16, "O'zbekcha", [2, 4, 5], "Navoiyning \"Xamsa\"sini dostonma-doston o'qiymiz.", 3, x(["uz"], 10, false, 18, 6, "Navoiyning qaysi dostonini o'qigansiz?"), 40],
  [8, "Jadidlar asarlari", "public", 58, "O'zbekcha", [2, 5, 7], "Jadid adabiyoti va uning davri haqida o'qiymiz, bahslashamiz.", 2, x(["uz"], 11, true, 66, 4), 140],
  [9, "Kechki klassika", "private", 33, "O'zbek, Rus", [2, 6], "Jahon klassikasi kechqurun, choy bilan.", 5, x(["uz", "ru"], 12, true, 49, 2, "Oxirgi o'qigan klassik asaringiz?"), 60],
  [10, "She'riyat kechalari", "public", 19, "O'zbekcha", [4, 5], "Har hafta bitta shoir, bitta kecha.", 8, x(["uz"], 13, false, 25, 7), 25],
  [11, "Detektiv klubi", "public", 47, "O'zbek, Ingliz", [9], "Kim qotil? Har bosqichda taxminlarimizni yozamiz.", 6, x(["uz", "en"], 14, true, 58, 8), 35],
  [12, "Non-fikshn davrasi", "public", 84, "O'zbekcha", [8, 7], "Ilmiy-ommabop kitoblar: tarix, psixologiya, iqtisod.", 7, x(["uz"], 15, true, 77, 1), 230],
  [13, "Yosh kitobxonlar", "public", 136, "O'zbekcha", [1, 3], "16–25 yoshdagilar uchun ochiq davra.", 4, x(["uz"], 16, true, 95, 3), 400],
  [14, "Tolstoy yili", "private", 21, "Rus", [2, 6], "Bir yil davomida Tolstoyning asosiy romanlari.", 2, x(["ru"], 17, false, 15, 7, "Nega aynan Tolstoy?"), 20],
  [15, "Tog'ay Murod muxlislari", "public", 39, "O'zbekcha", [5, 6], "Tog'ay Murod va zamonaviy o'zbek nasri.", 3, x(["uz"], 18, false, 33, 5), 110],
  [16, "Tarixiy romanlar", "public", 52, "O'zbekcha", [7, 6, 5], "Tarixiy romanlarni tarixiy manbalar bilan solishtirib o'qiymiz.", 8, x(["uz"], 19, true, 54, 2), 180],
  [17, "Austen & co", "private", 12, "Ingliz", [2, 6], "Regency romances and their modern readings.", 7, x(["en"], 20, false, 9, 6, "Elizabeth or Darcy?"), 12],
  [18, "Magik realizm", "public", 28, "O'zbek, Rus", [1, 6], "Markes, Borxes va ularning izdoshlari.", 5, x(["uz", "ru"], 21, false, 27, 3), 55],
  [19, "Ofis kitob klubi", "private", 23, "O'zbekcha", [8], "Tushlik tanaffusida 20 bet.", 8, x(["uz"], 15, false, 12, 4, "Qaysi jamoada ishlaysiz?"), 8],
  [20, "Ingliz tilida o'qiymiz", "public", 101, "Ingliz", [1, 6], "Practice English by reading together. All levels welcome.", 6, x(["en"], 20, true, 81, 1), 260],
  [21, "Kitob va kino", "public", 44, "O'zbek, Rus", [1, 6], "Avval kitob, keyin kino — va farqlari haqida bahs.", 4, x(["uz", "ru"], 17, false, 37, 8), 95],
  [22, "Bolalar adabiyoti", "public", 17, "O'zbekcha", [1], "Ota-onalar uchun: farzandlarimizga nima o'qib beramiz?", 7, x(["uz"], null, false, 6, 5), 5],
  [23, "Oybek o'qishlari", "private", 14, "O'zbekcha", [2, 5], "Oybekning romanlari va she'riyati.", 3, x(["uz"], 9, false, 11, 7, "Oybekning qaysi asarini o'qigansiz?"), 70],
  [24, "Maxfiy davra", "secret", 9, "O'zbekcha", [2], "Faqat taklif bilan.", 1, x(["uz"], 7, false, 5, 2), 30],
];

export const seedClubExtras: Record<number, SeedClubExtra> = Object.fromEntries(clubRows.map((r) => [r[0], r[8]]));

export const seedClubs: GetClub[] = clubRows.map(([id, name, type, members, language, genreIds, description, ownerId, , createdDaysAgo]) => ({
  ...club(id, name, type, members, language, genreIds, description, ownerId),
  created_at: daysAgo(createdDaysAgo),
}));

/** Current book per club (club id → work id). */
export const seedCurrentWork: Record<number, number> = Object.fromEntries(
  clubRows.filter((r) => r[8].workId !== null).map((r) => [r[0], r[8].workId as number]),
);

/** Malika: owner of Qodiriy davrasi, member of Tungi fantastika. */
export const seedMemberships: GetMembership[] = (
  [
    [1, 1, 1, "club_owner"],
    [2, 1, 2, "club_moderator"],
    [3, 1, 3, "member"],
    [4, 1, 4, "member"],
    [5, 1, 5, "member"],
    [6, 1, 6, "member"],
    [7, 3, 1, "member"],
  ] as [number, number, number, MemberRole][]
).map(([id, clubId, userId, role]) => ({
  id,
  club_id: clubId,
  club_name: seedClubs.find((c) => c.id === clubId)!.name,
  user_id: userId,
  username: seedUsers.find((u) => u.id === userId)!.username,
  role,
  created_at: "2026-06-02T10:00:00+05:00",
}));

/* ---------- reading session (Qodiriy davrasi · O'tkan kunlar) ---------- */

export const seedSessions: GetReadingSession[] = [
  {
    id: 1,
    club_id: 1,
    club_name: "Qodiriy davrasi",
    work_id: 1,
    work_title: "O'tkan kunlar",
    deadline: "2026-11-24T20:00:00+05:00",
    status: "active",
    created_by_id: 1,
    created_by_username: "malika",
    completed_at: null,
    created_at: "2026-10-20T10:00:00+05:00",
  },
];

export const seedMilestones: GetMilestone[] = (
  [
    [1, "1-bosqich", 92, "2026-10-27"],
    [2, "2-bosqich", 184, "2026-11-03"],
    [3, "3-bosqich", 276, "2026-11-10"],
    [4, "4-bosqich", 368, "2026-11-17"],
  ] as const
).map(([id, label, value, date], i) => ({
  id,
  session_id: 1,
  label,
  boundary_type: "page",
  boundary_value: value,
  target_date: date,
  order_index: i,
  created_at: STAMP,
  updated_at: STAMP,
}));

/** Milestone the current user has finished up to (1 = finished 1-bosqich, reading 2-bosqich). */
export const seedFinishedMilestoneIndex = 0;

/* ---------- threads and posts ---------- */

function thread(id: number, title: string, milestoneId: number | null, authorId: number, createdAt: string, extra: Partial<GetThread> = {}): GetThread {
  return {
    id,
    session_id: milestoneId ? 1 : null,
    milestone_id: milestoneId,
    is_general: milestoneId === null,
    title,
    created_by_id: authorId,
    created_by_username: seedUsers.find((u) => u.id === authorId)!.username,
    is_locked: false,
    is_pinned: false,
    created_at: createdAt,
    updated_at: createdAt,
    ...extra,
  };
}

export const seedThreads: GetThread[] = [
  thread(1, "Otabekning Marg'ilonga safari — sizga qaysi lavha yoqdi?", 2, 2, hoursAgo(2)),
  thread(2, "Eski so'zlar ko'p — qaysi nashrni o'qiyapsiz?", 1, 3, daysAgo(1)),
  thread(3, "Birinchi taassurotlar", 3, 2, hoursAgo(3)),
  thread(4, "Davra qoidalari va jadval", null, 1, daysAgo(20), { is_pinned: true }),
  thread(5, "Keyingi kitob uchun takliflar", null, 4, daysAgo(4)),
];

function post(id: number, threadId: number, authorId: number, body: string, createdAt: string, extra: Partial<GetPost> = {}): GetPost {
  return {
    id,
    thread_id: threadId,
    parent_post_id: null,
    author_id: authorId,
    author_username: seedUsers.find((u) => u.id === authorId)!.username,
    title: "",
    body,
    is_spoiler: false,
    edited_at: null,
    deleted_at: null,
    created_at: createdAt,
    ...extra,
  };
}

export const seedPosts: GetPost[] = [
  post(1, 1, 2, "Qodiriy bozorni shunday tasvirlaydiki, o'qib turib shovqinini eshitgandek bo'ldim.", hoursAgo(2)),
  post(2, 1, 3, "Menga karvonsaroy sahnasi yoqdi — har bir detal o'z o'rnida.", hoursAgo(1)),
  post(3, 2, 3, "Men 1926-yilgi nashrning qayta ishlanganini o'qiyapman, izohlari juda foydali.", daysAgo(1)),
  post(4, 3, 2, "Bu qismda voqealar keskin tezlashdi. Qodiriy tasvirlari shunchalik jonliki, ba'zi sahifalarni ikki marta o'qidim. Sizlarga qaysi o'rin ko'proq ta'sir qildi?", hoursAgo(3)),
  post(5, 3, 3, "Kumushning maktubi meni yig'latdi. Bu sahnani hech kutmagan edim.", hoursAgo(2)),
  post(6, 3, 4, "Homid bilan bog'liq burilish oldindan sezilgan edi, lekin baribir kuchli yozilgan.", hoursAgo(1)),
  post(7, 3, 5, "Yusufbek hojining nutqi — romanning eng kuchli joylaridan biri deb o'ylayman.", minutesAgo(40)),
  post(8, 4, 1, "Har dushanba yangi bosqich ochiladi. Muhokamalarda spoyler belgisini unutmang!", daysAgo(20)),
];

/* ---------- activities ---------- */

export const seedEvents: GetClubEvent[] = [
  {
    id: 1,
    club_id: 1,
    title: "Birinchi yarim — onlayn suhbat",
    description: "1–2-bosqichlar bo'yicha jonli suhbat. Kamera ixtiyoriy.",
    start_at: "2026-11-15T20:00:00+05:00",
    end_at: "2026-11-15T21:30:00+05:00",
    timezone: "Asia/Tashkent",
    location_text: "Google Meet",
    meeting_url: "https://meet.google.com/kyt-abd-avr",
    created_by_id: 1,
    created_by_username: "malika",
    created_at: daysAgo(6),
    updated_at: daysAgo(6),
  },
];

export const seedPolls: GetVotingPoll[] = [
  {
    id: 1,
    club_id: 1,
    club_name: "Qodiriy davrasi",
    created_by_id: 1,
    created_by_username: "malika",
    closes_at: "2026-11-20T23:59:00+05:00",
    status: "active",
    created_at: daysAgo(3),
    updated_at: daysAgo(3),
  },
];

export const seedCandidates: GetPollCandidate[] = [
  { id: 1, poll_id: 1, work_id: 7, work_title: "Kecha va kunduz" },
  { id: 2, poll_id: 1, work_id: 8, work_title: "Sarob" },
  { id: 3, poll_id: 1, work_id: 9, work_title: "Ufq" },
];

/** 9 / 6 / 3 votes, as in the design; Malika voted for "Kecha va kunduz". */
export const seedVotes: GetPollVote[] = [
  ...Array.from({ length: 9 }, (_, i) => ({ c: 1, u: i === 0 ? 1 : 100 + i })),
  ...Array.from({ length: 6 }, (_, i) => ({ c: 2, u: 200 + i })),
  ...Array.from({ length: 3 }, (_, i) => ({ c: 3, u: 300 + i })),
].map(({ c, u }, i) => ({
  id: i + 1,
  poll_id: 1,
  user_id: u,
  username: null,
  candidate_id: c,
  created_at: daysAgo(2),
  updated_at: daysAgo(2),
}));

/* ---------- notifications and feed ---------- */

export const seedNotifications: GetNotification[] = [
  {
    id: 1,
    user_id: 1,
    username: "malika",
    club_id: 1,
    club_name: "Qodiriy davrasi",
    category: "discussion_prompt",
    title: "Yangi muhokama: Otabekning Marg'ilonga safari",
    body: "Sardor T. 2-bosqichda yangi mavzu ochdi.",
    object_type: "post",
    object_id: 1,
    is_read: false,
    created_at: hoursAgo(2),
  },
  {
    id: 2,
    user_id: 1,
    username: "malika",
    club_id: 1,
    club_name: "Qodiriy davrasi",
    category: "event_reminder",
    title: "Yakshanba, 20:00 — onlayn suhbat",
    body: "Birinchi yarim — onlayn suhbat. Google Meet.",
    object_type: "event",
    object_id: 1,
    is_read: false,
    created_at: hoursAgo(5),
  },
  {
    id: 3,
    user_id: 1,
    username: "malika",
    club_id: 1,
    club_name: "Qodiriy davrasi",
    category: "poll_opening",
    title: "So'rovnoma ochildi: Keyingi kitob?",
    body: null,
    object_type: "poll",
    object_id: 1,
    is_read: true,
    created_at: daysAgo(3),
  },
  {
    id: 4,
    user_id: 1,
    username: "malika",
    club_id: 3,
    club_name: "Tungi fantastika",
    category: "join_approval",
    title: "Tungi fantastika klubiga qabul qilindingiz",
    body: null,
    object_type: "club",
    object_id: 3,
    is_read: true,
    created_at: daysAgo(9),
  },
];

export const seedFeed: FeedItem[] = [
  {
    type: "review",
    created_at: hoursAgo(4),
    actor_id: 3,
    actor_username: "aziza",
    club_id: null,
    club_name: null,
    review_id: 1,
    work_id: 7,
    work_title: "Kecha va kunduz",
    rating: 4.5,
    body: "Cho'lponning tili — sof she'riyat. Zebining taqdiri uzoq vaqt yodimdan chiqmadi.",
  },
  {
    type: "club",
    created_at: daysAgo(1),
    actor_id: 4,
    actor_username: "javohir",
    club_id: 3,
    club_name: "Tungi fantastika",
    review_id: null,
    work_id: 3,
    work_title: "Solaris",
    rating: null,
    body: null,
  },
];
