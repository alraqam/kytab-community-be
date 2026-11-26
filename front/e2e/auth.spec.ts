import { expect, test } from "@playwright/test";
import { freshUser, PASSWORD, sql, watch } from "./helpers";

test("register, verify, sign in by email, keep the session, sign out", async ({ page }) => {
  const w = watch(page);
  const username = `e2e_reg_${Date.now().toString(36)}`;
  const email = `${username}@kytabdavra.uz`;

  await test.step("register", async () => {
    await page.goto("/royxatdan-otish");
    await page.fill('input[name="name"]', "E2E Ro'yxat");
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="new-password"]', PASSWORD);
    await page.locator('input[type="checkbox"]').first().check({ force: true });
    await page.click('button[type="submit"]');
    await page.waitForURL(/tekshiring/);
  });

  await test.step("unverified sign-in is refused", async () => {
    await page.goto("/kirish");
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    await expect(page.getByRole("alert").first()).toContainText("tasdiqlanmagan");
  });

  await test.step("verified user signs in by email; consent from registration is recorded", async () => {
    sql(`update users set is_verified=true where username='${username}'`);
    await page.fill('input[name="username"]', email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/kirish"));
    await expect.poll(() => sql(`select count(*) from consent_records c join users u on u.id=c.user_id where u.username='${username}'`)).toBe("2");
  });

  await test.step("a broken access token is refreshed", async () => {
    await page.evaluate(() => localStorage.setItem("kd.access", "broken.token.value"));
    await page.goto("/sozlamalar/akkaunt", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/sozlamalar\/akkaunt/);
  });

  await test.step("sign out revokes the session", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: /Akkaunt menyusi/ }).click();
    await page.getByRole("menuitem", { name: "Chiqish" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Chiqish" }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("kd.access"))).toBeNull();
    expect(sql(`select count(*) from sessions s join users u on u.id=s.user_id where u.username='${username}' and s.revoked_at is null`)).toBe("0");
  });

  await test.step("forgot password accepts the email", async () => {
    await page.goto("/parolni-tiklash");
    await page.fill('input[type="email"]', email);
    await page.click('button[type="submit"]');
    await expect(page.getByText("Havola yuborildi")).toBeVisible();
  });

  // The 401s from the broken token and the 403 from the unverified sign-in are expected.
  w.problems.splice(0, w.problems.length, ...w.problems.filter((p) => !/ 401$/.test(p)));
  w.check();
});

test("legal documents can be read before accepting them", async ({ page, request }) => {
  const w = watch(page);
  const username = await freshUser(request, "consent");
  await page.goto("/kirish");
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/kirish"), { timeout: 15_000 });
  const consent = page.getByRole("dialog").filter({ hasText: "roziman" });
  await expect(consent).toBeVisible();

  await test.step("the document opened from the dialog is readable, with a bar to accept", async () => {
    const [doc] = await Promise.all([page.context().waitForEvent("page"), consent.getByRole("link", { name: /Foydalanish shartlari/ }).click()]);
    await doc.waitForLoadState("networkidle");
    await expect(doc.getByRole("dialog")).toHaveCount(0);
    const bar = doc.getByRole("region", { name: "Shartlarni qabul qilish" });
    await expect(bar).toBeVisible();

    await bar.getByRole("button", { name: "Qabul qilish" }).click();
    const dialog = doc.getByRole("dialog").filter({ hasText: "roziman" });
    await dialog.locator('input[type="checkbox"]').first().check({ force: true });
    await dialog.getByRole("button", { name: "Qabul qilaman" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(bar).toHaveCount(0);
  });

  await expect.poll(() => sql(`select count(*) from consent_records c join users u on u.id=c.user_id where u.username='${username}'`)).toBe("2");
  w.check();
});
