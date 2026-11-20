import { expect, test } from "@playwright/test";
import { clubId, freshUser, login, sql, userId, watch } from "./helpers";

const member = (club: number, uid: number) => sql(`select count(*) from club_membership where club_id=${club} and user_id=${uid}`) === "1";

test("member journey in Qodiriy davrasi", async ({ page, request }) => {
  const w = watch(page);
  const user = await freshUser(request, "club");
  const uid = userId(user);
  const club = clubId("Qodiriy davrasi");
  const stage3 = Number(sql(`select m.id from milestones m join reading_sessions r on r.id=m.session_id where r.club_id=${club} and m.label='3-bosqich'`));
  const thread = Number(sql(`select id from threads where milestone_id=${stage3} order by id limit 1`));
  await login(page, user);

  await test.step("join the public club", async () => {
    await page.goto(`/davra/${club}`);
    await page.getByRole("button", { name: "Qo'shilish" }).first().click();
    await expect.poll(() => member(club, uid)).toBe(true);
  });

  await test.step("stage 3 posts are locked before the progress update", async () => {
    await page.goto(`/davra/${club}/muhokamalar/${thread}`);
    await expect(page.getByText("Hali bu sahifalarga yetmadingiz")).toBeVisible();
  });

  await test.step("Qayergacha o'qidim? → 3-bosqich", async () => {
    await page.goto(`/davra/${club}`);
    await page.getByRole("button", { name: /Qayergacha o'qidim/ }).first().click();
    const dlg = page.getByRole("dialog");
    await dlg.getByText("3-bosqich", { exact: true }).first().click();
    await dlg.getByRole("button", { name: "Saqlash" }).click();
    await dlg.waitFor({ state: "detached" });
    await expect
      .poll(() => sql(`select m.label from milestone_progress p join milestones m on m.id=p.milestone_id join reading_sessions r on r.id=m.session_id where p.user_id=${uid} and r.club_id=${club}`))
      .toBe("3-bosqich");
  });

  await test.step("stage 3 posts open; spoiler posts stay behind a reveal", async () => {
    await page.goto(`/davra/${club}/muhokamalar/${thread}`);
    await expect(page.getByText("voqealar keskin tezlashdi")).toBeVisible();
    await expect(page.getByRole("button", { name: /ochib|ochish/i }).first()).toBeVisible();
  });

  await test.step("reply and react", async () => {
    const reply = `E2E javob ${Date.now().toString(36)}: men ham shu joyni ikki marta o'qidim.`;
    await page.locator("textarea").last().fill(reply);
    await page.getByRole("button", { name: "Yuborish" }).last().click();
    await expect(page.getByRole("article").getByText(reply)).toBeVisible();
    expect(sql(`select count(*) from posts where author_id=${uid} and thread_id=${thread}`)).toBe("1");
    await page.getByRole("button", { name: "Reaksiya qo'shish" }).first().click();
    await page.getByRole("menu", { name: "Reaksiyalar" }).locator("button").first().click();
    await expect.poll(() => sql(`select count(*) from post_reactions where user_id=${uid}`)).toBe("1");
  });

  await test.step("new thread defaults to my stage", async () => {
    await page.goto(`/davra/${club}/muhokamalar/yangi`);
    await page.getByLabel("Sarlavha").fill("E2E: Homid haqida");
    await page.locator("textarea").first().fill("Homid obrazi sizga qanday tuyuldi?");
    await page.getByRole("button", { name: "Joylash" }).click();
    await page.waitForURL(/muhokamalar\/\d+$/);
    expect(sql(`select milestone_id from threads where created_by_id=${uid} order by id desc limit 1`)).toBe(String(stage3));
  });

  await test.step("RSVP and vote", async () => {
    await page.goto(`/davra/${club}`);
    await page.getByRole("radiogroup", { name: "Borasizmi?" }).getByText("Boraman").first().click();
    await expect.poll(() => sql(`select response from event_rsvps where user_id=${uid}`)).toBe("yes");
    await page.goto(`/davra/${club}/sorovnoma`);
    await page.getByRole("button", { name: "Ovoz berish" }).first().click();
    await expect.poll(() => sql(`select count(*) from poll_votes where user_id=${uid}`)).toBe("1");
  });

  w.check();
});

test("private club: join request with an answer, accepted by the owner", async ({ browser, request }) => {
  const user = await freshUser(request, "req");
  const uid = userId(user);
  const club = clubId("Xamsa davrasi"); // private, owner aziza, has a join question

  const asker = await browser.newPage();
  const w1 = watch(asker);
  await login(asker, user);
  await asker.goto(`/davra/${club}`);
  await asker.getByRole("button", { name: "So'rov yuborish" }).first().click();
  const dlg = asker.getByRole("dialog");
  await expect(dlg).toContainText("Navoiyning qaysi dostonini");
  await dlg.locator("textarea, input[type=text]").first().fill("Farhod va Shirin");
  await dlg.getByRole("button", { name: "So'rov yuborish" }).click();
  await dlg.waitFor({ state: "detached" });
  expect(sql(`select status||'|'||answer from club_join_request where club_id=${club} and user_id=${uid}`)).toBe("pending|Farhod va Shirin");
  await asker.reload();
  await expect(asker.getByRole("button", { name: "So'rov yuborildi" })).toBeVisible();
  w1.check();

  const owner = await browser.newPage();
  const w2 = watch(owner);
  await login(owner, "aziza");
  await owner.goto(`/davra/${club}/azolar`);
  const accept = owner.getByRole("button", { name: "Qabul qilish" });
  await owner.locator("li, article, div").filter({ hasText: "Farhod va Shirin" }).filter({ has: accept }).last().getByRole("button", { name: "Qabul qilish" }).click();
  await expect.poll(() => member(club, uid)).toBe(true);
  w2.check();
});

test("secret club: invite link made by the owner, used by a new reader", async ({ browser, request }) => {
  const club = clubId("Maxfiy davra"); // secret, owner malika

  const owner = await browser.newPage();
  const w1 = watch(owner);
  await login(owner, "malika");
  await owner.goto(`/davra/${club}`);
  await owner.getByRole("button", { name: "Taklif qilish" }).first().click();
  const dlg = owner.getByRole("dialog");
  await dlg.getByRole("button", { name: "Havola yaratish" }).click();
  const url = await dlg.getByLabel("Taklif havolasi").inputValue();
  expect(url).toMatch(/\/davra\/t\/[A-Za-z0-9_-]+$/);
  w1.check();

  const user = await freshUser(request, "inv");
  const guest = await browser.newPage();
  const w2 = watch(guest);
  await login(guest, user);
  await guest.goto(new URL(url).pathname);
  await guest.getByRole("button", { name: "Qo'shilish" }).first().click();
  await expect.poll(() => member(club, userId(user))).toBe(true);
  w2.check();
});

test("create a club with the 4-step wizard", async ({ page, request }) => {
  const w = watch(page);
  const user = await freshUser(request, "own");
  const name = `E2E klub ${Date.now().toString(36)}`;
  await login(page, user);
  const next = () => page.getByRole("button", { name: /Davom etish|Klubni yaratish/ }).click();

  await page.goto("/davra/yangi");
  await page.getByLabel("Klub nomi").fill(name);
  await page.getByLabel("Tavsif").fill("E2E: yaratish ustasini sinash uchun klub.");
  await page.getByRole("radiogroup", { name: "Muqova rangi" }).getByRole("radio").nth(3).click();
  await next();

  await page.getByLabel("Kitob yoki muallif").fill("Kecha va kunduz");
  const result = page.getByRole("list", { name: "Topilgan kitoblar" }).getByRole("button", { name: /Kecha va kunduz/ });
  await result.first().click();
  await next();

  await next(); // default schedule
  await expect.poll(() => sql(`select count(*) from reading_sessions r join clubs c on c.id=r.club_id where c.name='${name}'`)).toBe("1");
  const id = sql(`select id from clubs where name='${name}'`);
  expect(sql(`select w.canonical_title from reading_sessions r join works w on w.id=r.work_id where r.club_id=${id}`)).toBe("Kecha va kunduz");
  expect(Number(sql(`select count(*) from milestones m join reading_sessions r on r.id=m.session_id where r.club_id=${id}`))).toBeGreaterThan(0);

  await expect(page.getByLabel("Taklif havolasi")).toBeVisible();
  await page.getByRole("button", { name: /Klub sahifasiga o'tish/ }).click();
  await page.waitForURL(new RegExp(`/davra/${id}$`));
  w.check();
});
