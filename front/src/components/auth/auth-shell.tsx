import Link from "next/link";
import type { ReactNode } from "react";
import { HeroSurface } from "@/components/layout/hero";
import { Wordmark } from "@/components/layout/wordmark";

/**
 * Layout for sign-in screens (our design in the PDF style): blue panel on the
 * left on desktop, a compact blue band on phones, the form on the right.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="p-2 sm:p-4 lg:sticky lg:top-0 lg:h-dvh lg:p-5">
        <HeroSurface className="flex h-full flex-col rounded-[1.75rem] px-6 py-6 sm:rounded-[2.5rem] sm:px-10 sm:py-8 lg:px-14 lg:py-12">
          <Wordmark onHero />
          <div className="hidden flex-1 flex-col justify-center lg:flex">
            <div>
              <h2 className="max-w-md text-5xl leading-[1.05] font-bold tracking-tight xl:text-6xl">
                Kitobxonlar davrasiga qo&apos;shiling
              </h2>
              <p className="mt-5 max-w-md text-lg text-white/85">
                Bitta kitob, bitta sur&apos;at, bitta suhbat. Har bosqich o&apos;z muhokamasiga ega — oldingi sahifalar sizni kutib turadi.
              </p>
            </div>
          </div>
          <p className="mt-3 text-[0.9375rem] text-white/85 lg:hidden">Bitta kitob, bitta sur&apos;at, bitta suhbat.</p>
        </HeroSurface>
      </div>

      <div className="flex flex-1 flex-col px-4 pt-8 pb-6 sm:px-8 lg:px-12 lg:pt-12">
        <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          {children}
        </main>
        <footer className="mx-auto mt-10 flex w-full max-w-md flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <nav aria-label="Huquqiy hujjatlar" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link href="/shartlar" className="hover:text-primary">
              Shartlar
            </Link>
            <Link href="/maxfiylik" className="hover:text-primary">
              Maxfiylik
            </Link>
            <Link href="/yordam" className="hover:text-primary">
              Yordam
            </Link>
          </nav>
          <span>© 2026 Kytab</span>
        </footer>
      </div>
    </div>
  );
}

/** Title block at the top of each auth screen. */
export function AuthHeading({ title, description, icon }: { title: ReactNode; description?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-8">
      {icon && (
        <span className="mb-5 inline-flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary [&>svg]:size-6">
          {icon}
        </span>
      )}
      <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">{title}</h1>
      {description && <p className="mt-2 text-base leading-relaxed text-muted">{description}</p>}
    </div>
  );
}

/** "Akkauntingiz yo'qmi? Ro'yxatdan o'ting" line under forms. */
export function AuthSwitch({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <p className="mt-8 text-center text-[0.9375rem] text-muted">
      {text}{" "}
      <Link href={href} className="font-semibold text-primary hover:underline">
        {link}
      </Link>
    </p>
  );
}
