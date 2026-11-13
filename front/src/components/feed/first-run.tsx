"use client";

import { ArrowRight, BookMarked, Check, Search, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";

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
export function FirstRun({ userId, username, hasClub }: { userId: number; username: string; hasClub: boolean }) {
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
