# End-to-end tests

Browser tests (Playwright) that drive the real front against the real backend and check the
database after each action. They catch front/back mismatches that unit tests miss.

## Before running

1. Start the stack with the front in **real** mode (not mocks):

   ```bash
   NEXT_PUBLIC_USE_MOCKS=false docker compose up -d
   docker compose exec api alembic upgrade head
   ```

2. Load the demo data once (refuses to run twice):

   ```bash
   docker compose exec api python scripts/seed_dev.py
   ```

   Seed users: malika, sardor, aziza, javohir, kamola, nodir, dilnoza, bekzod, admin, moderator,
   kutubxonachi (librarian). Password for all: `Kitob2026!`.

## Run

```bash
cd front
npm run e2e                 # all tests
npx playwright test clubs   # one file
npm run e2e:report          # open the last HTML report
```

The tests use the installed Google Chrome. To use Playwright's own browser instead:
`npx playwright install chromium` and `E2E_CHANNEL=chromium npm run e2e`.

## How they work

- Each test registers its own fresh `e2e_…` users through the API (marked verified in the DB),
  so the tests can run again and again; the seed only provides content (clubs, books, owners).
- The database is read through the `postgres-db` container (`docker exec … psql`), using
  `POSTGRES_USER` / `POSTGRES_DB` from the repo's root `.env`.
- Every test fails on page errors, console errors and API errors other than the expected ones
  (empty states, locked profiles), listed in `helpers.ts`.

| File | Covers |
| --- | --- |
| `smoke.spec.ts` | every route for guest, member, admin and librarian |
| `auth.spec.ts` | register, unverified refusal, sign in by email, token refresh, sign out, forgot password |
| `library.spec.ts` | shelf, page marks, finish, review with stars and spoiler, likes |
| `clubs.spec.ts` | join, spoiler gate, progress, reply, reaction, stage thread, RSVP, vote, join request, invite link, create wizard |
| `social.spec.ts` | follow, followers-only request and approval, guest profile prompt, public names |
| `staff.spec.ts` | complaint → admin dismiss, book submission → librarian approve |
| `catalog.spec.ts` | search, then "Boshqa kitoblarni izlash" brings the next Open Library books (needs internet) |

Settings for other setups: `E2E_BASE_URL` (front, default `http://localhost:3000`), `E2E_API_URL`
(default `http://localhost:8000/api/v1`), `E2E_PG_CONTAINER` (default `postgres-db`), `E2E_REDIS_CONTAINER` (default `bookclub-redis`).
