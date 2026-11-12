"use client";

import { ArrowRight, BookMarked, CalendarDays, Check, EyeOff, Palette, Search, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { ButtonLink, Card, ClubAvatar, Tag } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { FullPageSpinner } from "@/lib/auth/guards";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";

const ROLE_LABEL = { club_owner: "egasi", club_moderator: "moderator", member: "a'zo" } as const;

/* ---------- guest ---------- */

const FEATURES = [
  {
    icon: <EyeOff />,
    title: "Spoylersiz muhokama",
    text: "Har bosqich o'z muhokamasiga ega. Siz yetmagan sahifalar haqidagi fikrlar yopiq turadi.",
  },
  {
    icon: <BookMarked />,
    title: "Bir sur'atda o'qish",
    text: "Klub jadvali kitobni bosqichlarga bo'ladi — hamma birga, shoshilmasdan o'qiydi.",
  },
  {
    icon: <CalendarDays />,
    title: "Uchrashuvlar va so'rovnomalar",
    text: "Onlayn suhbatlar, keyingi kitob uchun ovoz berish va o'qilganlar tarixi.",
  },
];

function GuestHome() {
  return (
    <PageShell
      hero={
        <Container className="pt-10 pb-16 text-center sm:pt-16 sm:pb-24">
          <h1 className="text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl lg:text-7xl">
            Kitobxonlar
            <br />
            davrasiga qo&apos;shiling
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-white/90 sm:text-lg">
            Bitta kitob, bitta sur&apos;at, bitta suhbat. Har bosqich o&apos;z muhokamasiga ega — oldingi sahifalar sizni kutib turadi.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/royxatdan-otish" variant="white" size="lg">
              Ro&apos;yxatdan o&apos;tish
            </ButtonLink>
            <ButtonLink href="/kirish" variant="hero" size="lg">
              Kirish
            </ButtonLink>
          </div>
        </Container>
      }
    >
      <Container className="pt-10 sm:pt-14">
        <div className="grid gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} padding="lg">
              <span className="mb-5 inline-flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary [&>svg]:size-5.5">
                {f.icon}
              </span>
              <h2 className="text-xl font-semibold text-ink">{f.title}</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{f.text}</p>
            </Card>
          ))}
        </div>
        <div className="mt-8 text-center">
          <ButtonLink href="/davra" variant="soft" rightIcon={<ArrowRight className="size-4" />}>
            Klublarni ko&apos;rish
          </ButtonLink>
        </div>
      </Container>
    </PageShell>
  );
}

/* ---------- first run ---------- */

function onboardingKey(userId: number) {
  return `kd.onboarding.dismissed.${userId}`;
}

function readDismissed(userId: number): boolean {
  try {
    return localStorage.getItem(onboardingKey(userId)) === "1";
  } catch {
    return false;
  }
}

/** Checklist for new accounts: join a club, add a book, fill in the profile. */
function FirstRun({ userId, username, hasClub }: { userId: number; username: string; hasClub: boolean }) {
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));
  if (dismissed) return null;

  const steps = [
    { done: hasClub, icon: <Search />, title: "Klub toping", text: "O'zingizga yoqqan kitob bo'yicha davraga qo'shiling.", href: "/davra", cta: "Klublar" },
    { done: false, icon: <BookMarked />, title: "Javoningizga kitob qo'shing", text: "O'qiyotgan va o'qimoqchi bo'lgan kitoblaringizni belgilang.", href: "/kitoblar", cta: "Katalog" },
    { done: false, icon: <UserRound />, title: "Profilingizni to'ldiring", text: "Sevimli janrlaringiz va o'zingiz haqingizda yozing.", href: `/profil/${username}`, cta: "Profil" },
  ];

  return (
    <Card padding="lg" className="relative mt-8">
      <button
        type="button"
        aria-label="Yopish"
        onClick={() => {
          setDismissed(true);
          try {
            localStorage.setItem(onboardingKey(userId), "1");
          } catch {
            /* storage unavailable */
          }
        }}
        className="absolute top-5 right-5 inline-flex size-9 items-center justify-center rounded-full bg-surface-muted text-ink hover:bg-surface-sunken"
      >
        <X className="size-4" />
      </button>
      <h2 className="pr-12 text-xl font-semibold text-ink sm:text-2xl">Boshlash uchun 3 qadam</h2>
      <p className="mt-1 text-[0.9375rem] text-muted">Davra sizni kutmoqda — bir necha daqiqada hammasini sozlaysiz.</p>
      <ol className="mt-6 grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className={cn("flex flex-col rounded-panel p-5", s.done ? "bg-success-soft" : "bg-surface-muted")}>
            <span
              className={cn(
                "mb-4 inline-flex size-10 items-center justify-center rounded-full [&>svg]:size-4.5",
                s.done ? "bg-success text-white" : "bg-surface text-primary",
              )}
            >
              {s.done ? <Check strokeWidth={3} /> : s.icon}
            </span>
            <p className="text-xs font-semibold text-muted">{i + 1}-qadam</p>
            <h3 className="mt-0.5 text-[1.0625rem] font-semibold text-ink">{s.title}</h3>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">{s.text}</p>
            {!s.done && (
              <Link href={s.href} className="mt-4 inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold text-primary hover:underline">
                {s.cta} <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/* ---------- signed in ---------- */

function MemberHome() {
  const { user, profile } = useSession();
  const clubs = useQuery(() => api.clubs.myMemberships(), [user?.id]);
  const firstName = profile?.fullname?.split(" ")[0] ?? user?.username;
  const hasClub = (clubs.data?.length ?? 0) > 0;

  return (
    <PageShell>
      <Container className="pt-6 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">Xush kelibsiz, {firstName}</h1>
        <p className="mt-2 text-base text-muted sm:text-lg">Lenta 7-bosqichda quriladi.</p>

        {user && !clubs.loading && !hasClub && <FirstRun userId={user.id} username={user.username} hasClub={hasClub} />}

        {(clubs.loading || hasClub) && (
          <>
            <h2 className="mt-10 mb-4 text-xl font-semibold text-ink">Klublaringiz</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {clubs.loading &&
                Array.from({ length: 2 }, (_, i) => <Card key={i} className="h-28 animate-pulse bg-surface-sunken/60 shadow-none" />)}
              {clubs.data?.map((m) => (
                <Card key={m.id} className="flex items-center gap-4">
                  <ClubAvatar name={m.club_name ?? ""} />
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold text-ink">{m.club_name}</p>
                    <Tag tone={m.role === "member" ? "neutral" : "primary"} size="xs" className="mt-1">
                      {ROLE_LABEL[m.role]}
                    </Tag>
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}

        <Link
          href="/ui-kit"
          className="mt-10 inline-flex items-center gap-3 rounded-full bg-surface px-5 py-3 text-[0.9375rem] font-semibold text-primary shadow-card hover:bg-primary-soft"
        >
          <Palette className="size-4" aria-hidden />
          UI to&apos;plami
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Container>
    </PageShell>
  );
}

/**
 * Temporary home (Bosh sahifa) until the feed (K-Feed) in phase 7:
 * a landing for guests, a first-run checklist for new users, their clubs otherwise.
 */
export function HomePlaceholder() {
  const { status } = useSession();
  if (status === "loading") {
    return (
      <PageShell>
        <FullPageSpinner />
      </PageShell>
    );
  }
  return status === "guest" ? <GuestHome /> : <MemberHome />;
}
