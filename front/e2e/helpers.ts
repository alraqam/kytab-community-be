import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, type APIRequestContext } from "@playwright/test";

export const API = process.env.E2E_API_URL ?? "http://localhost:8000/api/v1";
/** Password of every seed user (backend/scripts/seed_dev.py). */
export const PASSWORD = "Kitob2026!";

/* ---------- database (through the postgres container) ---------- */

const rootEnv = (() => {
  try {
    const text = readFileSync(path.resolve(process.cwd(), "../.env"), "utf8");
    return Object.fromEntries(
      text
        .split("\n")
        .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
        .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
    );
  } catch {
    return {} as Record<string, string>;
  }
})();

const PG_CONTAINER = process.env.E2E_PG_CONTAINER ?? "postgres-db";

/** Runs one SQL statement in the dev database; rows come back as "a|b" lines. */
export function sql(statement: string): string {
  return execFileSync(
    "docker",
    ["exec", PG_CONTAINER, "psql", "-U", rootEnv.POSTGRES_USER ?? "postgres", "-d", rootEnv.POSTGRES_DB ?? "KytabCommunity", "-tAc", statement],
    { encoding: "utf8" },
  ).trim();
}

const REDIS_CONTAINER = process.env.E2E_REDIS_CONTAINER ?? "bookclub-redis";

/** Runs one redis-cli command in the dev Redis (password from the repo's root `.env`). */
export function redis(...args: string[]): string {
  return execFileSync(
    "docker",
    ["exec", REDIS_CONTAINER, "redis-cli", "-a", rootEnv.REDIS_PASSWORD ?? "", "--no-auth-warning", ...args],
    { encoding: "utf8" },
  ).trim();
}

export const userId = (username: string) => Number(sql(`select id from users where username='${username}'`));
export const clubId = (name: string) => Number(sql(`select id from clubs where name='${name.replace(/'/g, "''")}' and not is_archived order by id limit 1`));
/** Work id of a seed book by its number in the seed (editions use google_books_id "seed-gb-<n>"). */
export const seedWork = (n: number) => Number(sql(`select work_id from editions where google_books_id='seed-gb-${n}'`));

/* ---------- users ---------- */

let counter = 0;

/** Registers a fresh, verified user through the API and returns its username. */
export async function freshUser(request: APIRequestContext, label = "u"): Promise<string> {
  const username = `e2e_${label}_${Date.now().toString(36)}${counter++}`;
  const res = await request.post(`${API}/auth/register`, {
    data: { username, email: `${username}@kytabdavra.uz`, password: PASSWORD, fullname: `E2E ${label}` },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  sql(`update users set is_verified=true where username='${username}'`);
  return username;
}

/** Signs in through the login form and waits for the app. */
export async function login(page: Page, username: string, password = PASSWORD) {
  await page.goto("/kirish");
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/kirish"), { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
  // New accounts accept the legal documents on first sign-in.
  const consent = page.getByRole("dialog").filter({ hasText: "roziman" });
  if (await consent.count()) {
    await consent.locator('input[type="checkbox"]').first().check({ force: true });
    await consent.getByRole("button").last().click();
    await consent.waitFor({ state: "detached" });
  }
}

/* ---------- error watching ---------- */

/** API responses that are part of normal use (empty states, locked content). */
const EXPECTED = [
  /GET \/clubs\/\d+\/sessions\/\d+ 404/, // no club progress yet
  /GET \/clubs\/\d+\/poll\/active 404/, // no open poll
  /GET \/clubs\/\d+\/sessions\/active 404/,
  /\/progress\/pace 404/, // nothing logged yet
  /GET \/profile\/\d+ 403/, // followers-only / private profile
  /POST \/auth\/login 40[13]/,
  /POST \/auth\/refresh 401/,
];

/**
 * Collects page errors, console errors and unexpected API errors on a page.
 * Call `check()` at the end of a test to fail on anything collected.
 */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Failed to load resource|React DevTools|instant navigation/.test(t)) return;
    problems.push(`console: ${t.slice(0, 300)}`);
  });
  page.on("response", (r) => {
    if (!r.url().startsWith(API) || r.status() < 400) return;
    const line = `${r.request().method()} ${r.url().replace(API, "").split("?")[0]} ${r.status()}`;
    if (!EXPECTED.some((re) => re.test(line))) problems.push(`api: ${line}`);
  });
  return {
    problems,
    check: () => expect(problems, problems.join("\n")).toEqual([]),
  };
}
