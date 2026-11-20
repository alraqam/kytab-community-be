import { test } from "@playwright/test";
import { clubId, login, seedWork, sql, watch } from "./helpers";

/** Opens every route for each role and fails on crashes or unexpected API errors. */

function ids() {
  const club = clubId("Qodiriy davrasi");
  const thread = Number(sql(`select id from threads where club_id=${club} and milestone_id is not null order by id limit 1`));
  const general = Number(sql(`select id from threads where club_id=${club} and milestone_id is null order by id limit 1`));
  const event = Number(sql(`select id from events where club_id=${club} order by id limit 1`));
  const shelf = Number(sql(`select s.id from shelves s join users u on u.id=s.user_id where u.username='malika' and not s.is_default order by s.id limit 1`));
  const author = Number(sql(`select id from authors where name='Abdulla Qodiriy' order by id limit 1`));
  const series = Number(sql(`select id from series where name='Xamsa' order by id limit 1`));
  return { club, thread, general, event, shelf, work: seedWork(1), author, series, secret: clubId("Maxfiy davra"), closed: clubId("Patriarx hovuzi") };
}

const userRoutes = (i: ReturnType<typeof ids>) => [
  "/", "/davra", "/davra/katalog", "/davra/yangi",
  `/davra/${i.club}`, `/davra/${i.club}/azolar`, `/davra/${i.club}/jadval`, `/davra/${i.club}/muhokamalar`,
  `/davra/${i.club}/muhokamalar/${i.thread}`, `/davra/${i.club}/muhokamalar/${i.general}`, `/davra/${i.club}/muhokamalar/yangi`,
  `/davra/${i.club}/shikoyatlar`, `/davra/${i.club}/sorovnoma`, `/davra/${i.club}/sozlamalar`, `/davra/${i.club}/tarix`,
  `/davra/${i.club}/uchrashuvlar`, `/davra/${i.club}/uchrashuvlar/${i.event}`, `/davra/${i.closed}`, `/davra/${i.secret}`,
  "/javon", `/javon/${i.shelf}`, "/javon/import", "/kitoblar", `/kitoblar/${i.work}`, `/kitoblar/muallif/${i.author}`,
  `/kitoblar/turkum/${i.series}`, "/kitoblar/yangi", "/bildirishnomalar", "/bildirishnomalar/sozlamalar",
  "/profil/malika", "/profil/sardor", "/profil/malika/kuzatilayotganlar", "/profil/malika/kuzatuvchilar",
  "/sozlamalar", "/sozlamalar/akkaunt", "/sozlamalar/bildirishnomalar", "/sozlamalar/hisob", "/sozlamalar/hujjatlar",
  "/sozlamalar/malumotlar", "/sozlamalar/maxfiylik", "/sozlamalar/xavfli-hudud", "/sozlamalar/xavfsizlik",
  "/shartlar", "/maxfiylik", "/qoidalar", "/yordam", "/aloqa",
];

async function visitAll(page: import("@playwright/test").Page, routes: string[]) {
  for (const r of routes) {
    await test.step(r, async () => {
      await page.goto(r, { waitUntil: "networkidle", timeout: 45_000 });
    });
  }
}

test("guest pages", async ({ page }) => {
  const i = ids();
  const w = watch(page);
  await visitAll(page, ["/", "/davra", "/davra/katalog", `/davra/${i.club}`, "/kitoblar", `/kitoblar/${i.work}`, "/profil/malika", "/shartlar", "/maxfiylik", "/kirish", "/royxatdan-otish", "/parolni-tiklash"]);
  w.check();
});

test("member pages (malika)", async ({ page }) => {
  test.setTimeout(240_000);
  const i = ids();
  const w = watch(page);
  await login(page, "malika");
  await visitAll(page, userRoutes(i));
  w.check();
});

test("admin pages", async ({ page }) => {
  const i = ids();
  const w = watch(page);
  await login(page, "admin");
  await visitAll(page, ["/admin", "/admin/bayroqlar", "/admin/elonlar", "/admin/foydalanuvchilar", "/admin/jurnal", "/admin/kitob-takliflari", "/admin/klublar", "/admin/shikoyatlar", `/davra/${i.club}`]);
  w.check();
});

test("librarian pages", async ({ page }) => {
  const w = watch(page);
  await login(page, "kutubxonachi");
  await visitAll(page, ["/kutubxonachi", "/kutubxonachi/asarlar", "/kutubxonachi/janrlar", "/kutubxonachi/mualliflar", "/kutubxonachi/turkumlar"]);
  w.check();
});
