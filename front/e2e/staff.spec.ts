import { expect, test } from "@playwright/test";
import { clubId, freshUser, login, sql, userId, watch } from "./helpers";

test("report a post; an admin dismisses the complaint", async ({ browser, request }) => {
  const user = await freshUser(request, "rep");
  const club = clubId("Qodiriy davrasi");
  const general = Number(sql(`select id from threads where club_id=${club} and milestone_id is null order by id limit 1`));
  const comment = `E2E shikoyat ${Date.now().toString(36)}`;

  const reporter = await browser.newPage();
  const w1 = watch(reporter);
  await login(reporter, user);
  await reporter.goto(`/davra/${club}`);
  await reporter.getByRole("button", { name: "Qo'shilish" }).first().click();
  await expect.poll(() => sql(`select count(*) from club_membership where club_id=${club} and user_id=${userId(user)}`)).toBe("1");
  await reporter.goto(`/davra/${club}/muhokamalar/${general}`);
  await reporter.getByRole("button", { name: "Xabar amallari" }).first().click();
  await reporter.getByRole("menuitem", { name: "Shikoyat qilish" }).click();
  const dlg = reporter.getByRole("dialog");
  await dlg.getByRole("radio").first().check({ force: true });
  await dlg.getByLabel("Izoh (ixtiyoriy)").fill(comment);
  await dlg.getByRole("button", { name: "Yuborish" }).click();
  await dlg.waitFor({ state: "detached" });
  expect(sql(`select status from complaint where comment='${comment}'`)).toBe("pending");
  w1.check();

  const admin = await browser.newPage();
  const w2 = watch(admin);
  await login(admin, "admin");
  await admin.goto("/admin/shikoyatlar");
  const dismiss = admin.getByRole("button", { name: "Rad etish" });
  await admin.locator("article, li, div").filter({ hasText: comment }).filter({ has: dismiss }).last().getByRole("button", { name: "Rad etish" }).click();
  const confirm = admin.getByRole("dialog");
  if (await confirm.count()) await confirm.getByRole("button").last().click();
  await expect.poll(() => sql(`select status from complaint where comment='${comment}'`)).toBe("dismissed");
  w2.check();
});

test("submit a missing book; the librarian approves it as a new work", async ({ browser, request }) => {
  const user = await freshUser(request, "sub");
  const title = `E2E kitob ${Date.now().toString(36)}`;

  const reader = await browser.newPage();
  const w1 = watch(reader);
  await login(reader, user);
  await reader.goto("/kitoblar/yangi");
  await reader.locator("main input").nth(0).fill(title);
  await reader.locator("main input").nth(1).fill("E2E Muallif");
  await reader.getByRole("button", { name: "Yuborish" }).click();
  await expect.poll(() => sql(`select status from librarian_submission where title='${title}'`)).toBe("pending");
  w1.check();

  const librarian = await browser.newPage();
  const w2 = watch(librarian);
  await login(librarian, "kutubxonachi");
  await librarian.goto("/kutubxonachi");
  const approve = librarian.getByRole("button", { name: "Tasdiqlash" });
  await librarian.locator("li, article, div").filter({ hasText: title }).filter({ has: approve }).last().getByRole("button", { name: "Tasdiqlash" }).click();
  const dlg = librarian.getByRole("dialog");
  await dlg.getByText("Yangi asar yaratish").click();
  await dlg.getByRole("button", { name: "Asar yaratish va tasdiqlash" }).click();
  await expect.poll(() => sql(`select status from librarian_submission where title='${title}'`)).toBe("approved");
  expect(sql(`select resulting_work_id is not null from librarian_submission where title='${title}'`)).toBe("t");
  w2.check();
});
