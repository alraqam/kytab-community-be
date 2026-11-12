"use client";

import { Bell, BookMarked, LogOut, Menu, Moon, Settings, User, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { Avatar, ButtonLink, DropdownMenu, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/theme/theme";
import { Container } from "./container";
import { isActive, MAIN_NAV } from "./nav";
import { Wordmark } from "./wordmark";

/* ---------- nav links (need the pathname, so they sit in Suspense) ---------- */

function NavLinks({ onHero, pathname }: { onHero: boolean; pathname: string | null }) {
  return (
    <>
      {MAIN_NAV.map((item) => {
        const active = pathname ? isActive(pathname, item.href) : false;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative py-2 text-[1.0625rem] font-medium transition-colors",
              onHero ? "text-white/85 hover:text-white" : "text-text hover:text-primary",
              active && (onHero ? "font-semibold text-white" : "font-semibold text-primary"),
              active && "after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[3px] after:rounded-full",
              active && (onHero ? "after:bg-white" : "after:bg-primary"),
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

function ActiveNavLinks({ onHero }: { onHero: boolean }) {
  return <NavLinks onHero={onHero} pathname={usePathname()} />;
}

/* ---------- mobile menu ---------- */

function MobileMenu({ onHero }: { onHero: boolean }) {
  const pathname = usePathname();
  // Remember which page the menu was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (fn: (o: boolean) => boolean) => setOpenOn(fn(open) ? pathname : null);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? "Menyuni yopish" : "Menyu"}
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-full transition-colors",
          onHero ? "text-white hover:bg-white/15" : "text-ink hover:bg-surface",
        )}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {open && (
        <nav
          id="mobile-nav"
          aria-label="Asosiy menyu"
          className="absolute inset-x-3 top-[calc(100%+0.25rem)] z-40 flex flex-col rounded-panel border border-border bg-surface p-2 shadow-pop motion-safe:animate-[fade-in_120ms_ease-out]"
        >
          {MAIN_NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-xl px-4 py-3 text-base font-semibold",
                  active ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

/* ---------- right side ---------- */

function IconButton({ onHero, label, children, href, onClick }: {
  onHero: boolean;
  label: string;
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const cls = cn(
    "relative inline-flex size-10 items-center justify-center rounded-full transition-colors [&>svg]:size-[1.35rem]",
    onHero ? "text-white hover:bg-white/15" : "text-ink hover:bg-surface",
  );
  if (href) {
    return (
      <Link href={href} aria-label={label} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

function UserArea({ onHero }: { onHero: boolean }) {
  const { status, user, displayName, logout } = useSession();
  const { canSwitch } = useTheme();
  const toast = useToast();
  const unread = useQuery(() => (status === "authenticated" ? api.notifications.unreadCount() : Promise.resolve(0)), [status]);

  const themeButton = (
    <IconButton
      onHero={onHero}
      label="Tungi rejim"
      onClick={() => {
        // The toggle exists but has no effect until the dark and warm themes are designed.
        if (!canSwitch) toast.show({ title: "Tungi rejim tez orada", description: "Hozircha faqat kunduzgi rejim mavjud." });
      }}
    >
      <Moon />
    </IconButton>
  );

  if (status === "loading") {
    return (
      <div className="flex items-center gap-1 sm:gap-3">
        {themeButton}
        <span className={cn("size-10 rounded-full", onHero ? "bg-white/20" : "bg-surface-sunken")} />
      </div>
    );
  }

  if (status === "guest" || !user) {
    return (
      <div className="flex items-center gap-1 sm:gap-3">
        {themeButton}
        <ButtonLink href="/kirish" variant={onHero ? "white" : "primary"} size="sm">
          Kirish
        </ButtonLink>
      </div>
    );
  }

  const count = unread.data ?? 0;
  return (
    <div className="flex items-center gap-1 sm:gap-3">
      {themeButton}
      <IconButton onHero={onHero} href="/bildirishnomalar" label={count ? `Bildirishnomalar: ${count} ta yangi` : "Bildirishnomalar"}>
        <Bell />
        {count > 0 && (
          <span
            aria-hidden
            className={cn(
              "absolute top-1.5 right-1.5 size-2.5 rounded-full bg-danger ring-2",
              onHero ? "ring-[var(--c-hero-via)]" : "ring-bg",
            )}
          />
        )}
      </IconButton>
      <DropdownMenu
        header={
          <div className="min-w-0">
            <p className="truncate text-[0.9375rem] font-semibold text-ink">{displayName}</p>
            <p className="truncate text-sm text-muted">@{user.username}</p>
          </div>
        }
        items={[
          { label: "Profil", icon: <User />, href: `/profil/${user.username}` },
          { label: "Mening javonim", icon: <BookMarked />, href: "/javon" },
          { label: "Sozlamalar", icon: <Settings />, href: "/sozlamalar" },
          { type: "separator" },
          { label: "Chiqish", icon: <LogOut />, danger: true, onSelect: () => void logout() },
        ]}
        trigger={(props) => (
          <button {...props} type="button" aria-label="Hisob menyusi" className="ml-1 rounded-full">
            <Avatar name={displayName || user.username} variant={onHero ? "white" : "solid"} size="md" className="size-10 sm:size-11" />
          </button>
        )}
      />
    </div>
  );
}

/* ---------- header ---------- */

/**
 * Site header. `onHero` renders white text for use inside <Hero>; otherwise
 * it sits on the page background (navy text, blue active link).
 */
export function SiteHeader({ onHero = false }: { onHero?: boolean }) {
  return (
    <header className="relative z-30">
      <Container width="wide" className="relative flex h-20 items-center gap-3 sm:h-24 md:gap-10">
        <Suspense fallback={null}>
          <MobileMenu onHero={onHero} />
        </Suspense>
        <Wordmark onHero={onHero} />
        <nav aria-label="Asosiy menyu" className="hidden items-center gap-8 md:flex">
          <Suspense fallback={<NavLinks onHero={onHero} pathname={null} />}>
            <ActiveNavLinks onHero={onHero} />
          </Suspense>
        </nav>
        <div className="ml-auto">
          <UserArea onHero={onHero} />
        </div>
      </Container>
    </header>
  );
}
