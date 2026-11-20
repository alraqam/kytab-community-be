import { expect, test } from "@playwright/test";
import { API, freshUser, login, sql, userId, watch } from "./helpers";

const follows = (a: string, b: string) => sql(`select count(*) from follows where follower_id=${userId(a)} and followed_id=${userId(b)}`) === "1";

test("follow a public profile", async ({ page, request }) => {
  const w = watch(page);
  const user = await freshUser(request, "fol");
  await login(page, user);
  await page.goto("/profil/malika");
  await page.getByRole("button", { name: "Kuzatish", exact: true }).first().click();
  await expect.poll(() => follows(user, "malika")).toBe(true);
  await expect(page.getByRole("button", { name: /Kuzatilmoqda/ })).toBeVisible();
  w.check();
});

test("followers-only profile: request, approve, then follow", async ({ browser, request }) => {
  const target = await freshUser(request, "prv");
  const asker = await freshUser(request, "ask");

  const t = await browser.newPage();
  const w1 = watch(t);
  await login(t, target);
  await t.goto("/sozlamalar/maxfiylik");
  await t.getByText("Kuzatuvchilarga", { exact: true }).first().click();
  await expect.poll(() => sql(`select visibility from profiles where user_id=${userId(target)}`)).toBe("followers_only");
  w1.check();

  const a = await browser.newPage();
  const w2 = watch(a);
  await login(a, asker);
  await a.goto(`/profil/${target}`);
  await expect(a.getByText("Profil faqat kuzatuvchilarga ochiq")).toBeVisible();
  await a.getByRole("button", { name: "Kuzatish", exact: true }).first().click();
  await expect.poll(() => sql(`select count(*) from follow_requests where requester_id=${userId(asker)} and target_id=${userId(target)}`)).toBe("1");
  w2.check();

  await t.goto("/bildirishnomalar");
  await t.getByRole("button", { name: "Tasdiqlash" }).first().click();
  await expect.poll(() => follows(asker, target)).toBe(true);
});

test("guests are asked to sign in on profiles; names of private profiles still show in clubs", async ({ page, request }) => {
  const w = watch(page);
  await page.goto("/profil/malika");
  await expect(page.getByText("Profilni ko'rish uchun kiring")).toBeVisible();

  // A reader with a private profile: the full name is still public (shown next to posts and members).
  const hidden = await freshUser(request, "hid");
  sql(`update profiles set visibility='private' where user_id=${userId(hidden)}`);
  const names = await request.get(`${API}/profile/names?ids=${userId(hidden)}`);
  expect((await names.json())[0].fullname).toBe("E2E hid");
  w.check();
});
