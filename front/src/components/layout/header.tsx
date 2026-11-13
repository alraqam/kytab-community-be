"use client";

import { Bell, BookMarked, Check, Coffee, LogOut, Menu, Moon, Settings, ShieldCheck, Sun, User, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { LogoutModal } from "@/components/account/logout-modal";
import { Avatar, ButtonLink, DropdownMenu, type DropdownItem } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { ROLE_LABEL, staffLinks } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { useNotificationsChanged } from "@/lib/social/events";
import { paths } from "@/lib/social/paths";
import { THEME_LABEL, useTheme, type ThemeName } from "@/lib/theme/theme";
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
  const { user } = useSession();
  const staff = staffLinks(user?.role);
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
          {staff.length > 0 && (
            <>
              <p className="mt-2 border-t border-border px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Xodimlar</p>
              {staff.map((item) => (
                <Link key={item.href} href={item.href} className="flex items-center gap-2 rounded-xl px-4 py-3 text-base font-semibold text-ink hover:bg-surface-muted">
                  <ShieldCheck className="size-4.5" aria-hidden />
                  {item.label}
                </Link>
              ))}
            </>
          )}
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
  const { status, user } = useSession();
  const unread = useQuery(() => (status === "authenticated" ? api.notifications.unreadCount() : Promise.resolve(0)), [status]);
  useNotificationsChanged(unread.reload);

  const themeButton = <ThemeMenu onHero={onHero} />;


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
      <AccountMenu onHero={onHero} />
    </div>
  );
}

/* ---------- theme menu ---------- */

const THEME_ICON: Record<ThemeName, typeof Sun> = { regular: Sun, warm: Coffee, dark: Moon };

/** Kunduzgi / Iliq / Tungi. The button shows a sun in dark mode and a moon otherwise (Round 5). */
function ThemeMenu({ onHero }: { onHero: boolean }) {
  const { theme, setTheme } = useTheme();
  const items: DropdownItem[] = (Object.keys(THEME_LABEL) as ThemeName[]).map((t) => {
    const Icon = THEME_ICON[t];
    return {
      label: THEME_LABEL[t],
      icon: theme === t ? <Check /> : <Icon />,
      onSelect: () => setTheme(t),
    };
  });
  return (
    <DropdownMenu
      items={items}
      header={<p className="text-[0.8125rem] font-semibold text-muted">Ko&apos;rinish</p>}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`Ko'rinish: ${THEME_LABEL[theme]}`}
          className={cn(
            "relative inline-flex size-10 items-center justify-center rounded-full transition-colors [&>svg]:size-[1.35rem]",
            onHero ? "text-white hover:bg-white/15" : "text-ink hover:bg-surface",
          )}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </button>
      )}
    />
  );
}

/* ---------- account menu (avatar) ---------- */

/** Avatar button: opens a menu with the profile, shelf, settings, staff tools and sign-out. */
function AccountMenu({ onHero }: { onHero: boolean }) {
  const { user, displayName } = useSession();
  const [logout, setLogout] = useState(false);
  if (!user) return null;
  const name = displayName || user.username;
  const staff = staffLinks(user.role);
  const items: DropdownItem[] = [
    { label: "Profilim", icon: <User />, href: paths.profile({ id: user.id, username: user.username }, true) },
    { label: "Javonim", icon: <BookMarked />, href: "/javon" },
    { label: "Sozlamalar", icon: <Settings />, href: "/sozlamalar" },
    ...(staff.length
      ? [{ type: "separator" as const }, ...staff.map((l): DropdownItem => ({ label: l.label, icon: <ShieldCheck />, href: l.href }))]
      : []),
    { type: "separator" },
    { label: "Chiqish", icon: <LogOut />, onSelect: () => setLogout(true), danger: true },
  ];
  return (
    <>
      <DropdownMenu
        className="ml-1"
        items={items}
        header={
          <div className="flex items-center gap-3">
            <Avatar name={name} size="md" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{name}</p>
              <p className="truncate text-[0.8125rem] text-muted">
                @{user.username}
                {user.role !== "user" && ` · ${ROLE_LABEL[user.role]}`}
              </p>
            </div>
          </div>
        }
        trigger={(props) => (
          <button
            type="button"
            {...props}
            aria-label={`Akkaunt menyusi: ${name}`}
            className="rounded-full transition-opacity hover:opacity-90 focus-visible:ring-4 focus-visible:ring-[var(--c-focus)] focus-visible:outline-none"
          >
            <Avatar name={name} variant={onHero ? "white" : "solid"} size="md" className="size-10 sm:size-11" />
          </button>
        )}
      />
      <LogoutModal open={logout} onClose={() => setLogout(false)} />
    </>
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
