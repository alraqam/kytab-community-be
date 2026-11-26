import { expect, test } from "@playwright/test";
import { redis, watch } from "./helpers";

// Talks to the real Open Library (through the backend), so it needs internet access.
test("search more brings the next Open Library books into the catalog", async ({ page }) => {
  test.setTimeout(180_000);
  const w = watch(page);
  const q = "dragon";
  const stateKey = `catalog:open-library-search:eng:${q}`;
  redis("DEL", stateKey); // start as if the query was never looked up

  await page.goto(`/kitoblar?q=${q}`);
  const summary = page.getByText(new RegExp(`«${q}» bo'yicha (\\d+) ta kitob topildi`));
  await expect(summary).toBeVisible({ timeout: 30_000 });
  const found = async () => Number((await summary.textContent())?.match(/(\d+) ta kitob/)?.[1] ?? 0);

  const more = page.getByRole("button", { name: "Boshqa kitoblarni izlash" });

  await test.step("show every catalog result first", async () => {
    const yana = page.getByRole("button", { name: "Yana ko'rsatish" });
    // Wait for each page to finish loading: after the last one "Yana" gives way to "Boshqa…".
    while (await yana.isVisible()) {
      const loaded = page.waitForResponse((r) => r.url().includes("/books/"));
      await yana.click();
      await loaded;
      await expect(yana.or(more)).toBeVisible();
      await expect(page.locator('button[aria-busy="true"]')).toHaveCount(0);
    }
  });

  await test.step("Boshqa kitoblarni izlash reads the next Open Library page", async () => {
    const before = await found();
    const pagesRead = () => Number(redis("GET", stateKey).split(":")[0] || 0);
    const pagesBefore = pagesRead();
    // Open Library is sometimes slow (the backend then keeps the button): try up to 3 times.
    for (let attempt = 0; attempt < 3 && pagesRead() <= pagesBefore; attempt++) {
      await expect(more).toBeVisible();
      const response = page.waitForResponse((r) => r.url().includes("/books/") && r.url().includes("more=true"));
      await more.click();
      expect((await response).status()).toBe(200);
      await expect(more.or(page.getByText("Boshqa kitob topilmadi."))).not.toHaveAttribute("aria-busy", "true");
    }

    expect(pagesRead()).toBeGreaterThan(pagesBefore);
    // New books appear, or (when those pages held only books already in the catalog) a note says so.
    await expect
      .poll(async () => (await found()) > before || (await page.getByRole("status").filter({ hasText: "topilmadi" }).count()) > 0)
      .toBe(true);
  });

  w.check();
});
