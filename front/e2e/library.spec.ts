import { expect, test } from "@playwright/test";
import { freshUser, login, seedWork, sql, userId, watch } from "./helpers";

test("shelf, page logs, finish and review", async ({ page, request }) => {
  const w = watch(page);
  const user = await freshUser(request, "lib");
  const uid = userId(user);
  const sarob = seedWork(8); // 416 pages
  const shelfOf = () =>
    sql(`select s.name from shelf_items si join shelves s on s.id=si.shelf_id where s.user_id=${uid} and si.work_id=${sarob} and s.is_default`);
  await login(page, user);

  await test.step("add to O'qiyapman", async () => {
    await page.goto(`/kitoblar/${sarob}`);
    await page.getByRole("button", { name: "Javonga qo'shish" }).first().click();
    await page.getByRole("menuitem", { name: "O'qiyapman" }).click();
    await expect.poll(shelfOf).toBe("currently_reading");
  });

  await test.step("two page marks on the same day add up to the current page", async () => {
    for (const p of ["120", "150"]) {
      await page.getByRole("button", { name: "Betni belgilash" }).first().click();
      await page.getByLabel("Hozir qaysi betdasiz?").fill(p);
      await page.getByRole("dialog").locator('button[type="submit"]').click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
    }
    await expect.poll(() => sql(`select coalesce(sum(pages_read),0) from progress_logs where user_id=${uid}`)).toBe("150");
    await expect(page.getByText("150 / 416")).toBeVisible();
  });

  await test.step("finish: moves to O'qiganman and asks for a review", async () => {
    await page.getByRole("button", { name: /Holat: O'qiyapman/ }).first().click();
    await page.getByRole("menuitem", { name: "O'qiganman" }).click();
    await expect.poll(shelfOf).toBe("read");
    await expect(page.getByRole("dialog")).toContainText("Tabriklaymiz");
  });

  await test.step("review with 4.5 stars and a spoiler", async () => {
    const dlg = page.getByRole("dialog");
    await dlg.getByRole("slider").focus();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    await dlg.locator("textarea").fill("E2E: Qahhorning tili o'tkir. ||Oxiri fojiali.||");
    await dlg.locator('input[type="checkbox"]').check({ force: true });
    await dlg.getByRole("button", { name: /Fikrni joylash|Saqlash/ }).click();
    await dlg.waitFor({ state: "detached" });
    await expect.poll(() => sql(`select rating||'|'||contains_spoiler from reviews where user_id=${uid} and work_id=${sarob}`)).toBe("4.5|true");
  });

  await test.step("like and unlike someone else's review", async () => {
    await page.goto(`/kitoblar/${seedWork(1)}`);
    await page.getByRole("button", { name: /(^|\s)Yoqdi$/ }).first().click();
    await expect.poll(() => sql(`select count(*) from review_likes where user_id=${uid}`)).toBe("1");
    await page.reload();
    await page.getByRole("button", { name: /Yoqdi \(bekor qilish\)/ }).first().click();
    await expect.poll(() => sql(`select count(*) from review_likes where user_id=${uid}`)).toBe("0");
  });

  w.check();
});
