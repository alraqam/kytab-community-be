import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests against the real backend (not the mocks).
 * Needs: the docker stack up and migrated, the dev seed loaded
 * (`docker compose exec api python scripts/seed_dev.py`) and the front running with
 * NEXT_PUBLIC_USE_MOCKS=false. See e2e/README.md.
 */
export default defineConfig({
  testDir: "./e2e",
  // Tests share one database: run them one at a time.
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    viewport: { width: 1440, height: 900 },
    // Uses the installed Google Chrome by default; E2E_CHANNEL=chromium for Playwright's own build.
    channel: process.env.E2E_CHANNEL ?? "chrome",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
