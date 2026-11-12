# Kytab Davra — frontend

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4. UI copy is Uzbek (Latin) only.
Plan: [`../docs/plan-frontend.md`](../docs/plan-frontend.md).

## Run

```bash
cp .env.example .env.local   # NEXT_PUBLIC_USE_MOCKS=true by default
npm install
npm run dev                  # http://localhost:3000
```

`/ui-kit` shows every UI component (dev reference, not indexed).

### Mock logins (`NEXT_PUBLIC_USE_MOCKS=true`)

| Login | Password | Notes |
| --- | --- | --- |
| `malika` / `malika@kytab.uz` | anything | default signed-in user |
| `sardor` | anything | has 2FA: code `123456` or recovery code `ABCD-EFGH` |
| accounts you register | the one you chose | the "check email" screen shows the verification link; forgot-password shows the reset link |

Mock state lives in `localStorage` (`kd.mock.*`; club data in `kd.mock.db.v1`); clear it to reset.

Invite links to try: `/davra/t/8KQ2-MX4P` (closed club, with join question), `/davra/t/9PZE-QK31`
(expired), `/davra/t/HX4M-07BC` (revoked), `/davra/t/SEC1-RET0` (secret club). Email invitation:
`/club_invite?token=mock-invite-1`.

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Backend base, e.g. `http://localhost:8000/api/v1` |
| `NEXT_PUBLIC_USE_MOCKS` | `true` = in-browser mock adapter, signed in as Malika A. (`@malika`) |

## Layout

```
src/
  app/                    routes; (placeholders)/ holds stubs for later phases
  components/
    ui/                   UI kit (Button, Chip/Tag, Card, Avatar, ClubAvatar, BookCover,
                          Segmented, Toggle, Checkbox, RadioCards, Input/Textarea/Select,
                          SearchBar, Modal, DropdownMenu, ProgressBar/Ring, Stepper,
                          Pagination, SpoilerBlock, EmptyState, Toast)
    layout/               SiteHeader, Hero (blue header variant), PageShell, SiteFooter,
                          BackLink, Wordmark, Container, nav config
  lib/
    api/types/            TS mirrors of backend Pydantic schemas (one file per domain)
    api/contract.ts       `Api` interface both adapters implement
    api/real.ts           HTTP adapter (JWT, auto refresh on 401)
    api/index.ts          exports `api` = mock or real by env
    api/use-query.ts      small client data hook
    mocks/seed.ts         seed data from the PDF; mocks/adapter.ts implements `Api`
    auth/session.tsx      SessionProvider / useSession
    theme/theme.tsx       ThemeProvider (only "regular" is active)
    format/               Uzbek dates, relative time, counters, initials
```

## Conventions

- **Colors come from tokens only.** `globals.css` defines CSS variables under
  `[data-theme="regular"]` and maps them to Tailwind (`bg-primary`, `text-ink`, `text-muted`,
  `bg-surface-muted`, `rounded-card`, `shadow-card`, …). Dark and warm themes are empty slots.
  Never hard-code hex values in components.
- **Adding an endpoint:** add the type in `lib/api/types`, the method in `contract.ts`,
  then implement it in both `real.ts` and `mocks/adapter.ts`.
- **Routes** are Uzbek slugs: `/davra` (clubs), `/kitoblar` (catalog), `/javon` (shelf),
  `/davra/katalog`, `/davra/yangi`, `/davra/[clubId]`, `/davra/t/[code]` (invite links),
  `/kirish`, `/royxatdan-otish`, `/parolni-tiklash`, `/shartlar`, `/maxfiylik`, `/qoidalar`.
  Club room (`app/(clubs)/davra/[clubId]/`, one `ClubRoomProvider` in its layout): `muhokamalar`,
  `muhokamalar/yangi`, `muhokamalar/[threadId]`, `sorovnoma`, `uchrashuvlar`, `uchrashuvlar/[eventId]`,
  `tarix`; owner/moderators: `azolar`, `jadval`, `sozlamalar` (owner), `shikoyatlar`. Club-room API is
  `lib/api/contract-club.ts` (+ `real-club.ts`, `mocks/club-room*.ts`, mock key `kd.mock.club.v2`).
  Exceptions: `/verify-email`, `/password_reset` and `/club_invite` must keep these paths because
  the backend builds them into emails (`FRONTEND_URL/verify-email?token=…`).
- **Pending backend features** use types from `lib/api/types/pending.ts`; `real.ts` delegates them
  to the mock adapter (marked `[pending backend]`) until the endpoints exist.
- **Dynamic routes** read params as `<Suspense>{params.then(…)}</Suspense>` (cacheComponents).
- **Auth guards** are client-side (tokens live in `localStorage`): wrap pages in
  `<Suspense><RequireAuth>` or `<Suspense><GuestOnly>` from `lib/auth/guards`. Redirects keep
  `?next=` and only accept same-site paths (`safeNext`).
- **Consent:** the register checkbox is required, but the backend records consent only for
  signed-in users, so it is saved on the first sign-in (`ConsentGate`). Users missing the current
  Terms/Privacy versions get a blocking dialog.
- **Next 16 + `cacheComponents`:** components that read the current time (`Date.now()`,
  `formatRelative()` without `now`) must not run during prerender: render them from fetched
  data (after mount) or inside `<Suspense>`. `usePathname` / `useSearchParams` also need a
  Suspense boundary on dynamic routes. Read `node_modules/next/dist/docs/` before using
  unfamiliar APIs.
- Responsive down to 360px; desktop follows the 1440px PDF.
