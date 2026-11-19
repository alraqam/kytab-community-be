"use client";

import {
  BookCopy,
  Building2,
  Flag,
  Flame,
  Inbox,
  LayoutDashboard,
  Library,
  Megaphone,
  ScrollText,
  ShieldOff,
  Tags,
  ToggleRight,
  Users,
  UserPen,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink, EmptyState, SectionSelect } from "@/components/ui";
import type { UserRole } from "@/lib/api";
import { isAdmin, isLibrarian, isStaff, ROLE_LABEL } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";

export type StaffNeed = "staff" | "admin" | "librarian";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  need: StaffNeed;
}

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Umumiy ko'rinish", icon: LayoutDashboard, need: "staff" },
  { href: "/admin/shikoyatlar", label: "Shikoyatlar", icon: Flag, need: "staff" },
  { href: "/admin/foydalanuvchilar", label: "Foydalanuvchilar", icon: Users, need: "staff" },
  { href: "/admin/klublar", label: "Klublar", icon: Building2, need: "staff" },
  { href: "/admin/elonlar", label: "E'lonlar", icon: Megaphone, need: "staff" },
  { href: "/admin/kitob-takliflari", label: "Kitob takliflari", icon: Inbox, need: "admin" },
  { href: "/admin/bayroqlar", label: "Funksiya bayroqlari", icon: ToggleRight, need: "admin" },
  { href: "/admin/jurnal", label: "Audit jurnali", icon: ScrollText, need: "admin" },
];

export const LIBRARIAN_NAV: NavItem[] = [
  { href: "/kutubxonachi", label: "Takliflar navbati", icon: Inbox, need: "librarian" },
  { href: "/kutubxonachi/asarlar", label: "Asarlar", icon: BookCopy, need: "librarian" },
  { href: "/kutubxonachi/mualliflar", label: "Mualliflar", icon: UserPen, need: "librarian" },
  { href: "/kutubxonachi/turkumlar", label: "Turkumlar", icon: Library, need: "librarian" },
  { href: "/kutubxonachi/janrlar", label: "Janrlar", icon: Tags, need: "librarian" },
];

export function hasAccess(role: UserRole | null | undefined, need: StaffNeed) {
  return need === "admin" ? isAdmin(role) : need === "staff" ? isStaff(role) : isLibrarian(role);
}

function NavList({ items, pathname, role }: { items: NavItem[]; pathname: string | null; role?: UserRole }) {
  return (
    <ul className="flex gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-col lg:overflow-visible">
      {items
        .filter((item) => !role || hasAccess(role, item.need))
        .map((item) => {
          const root = item.href === "/admin" || item.href === "/kutubxonachi";
          const active = pathname ? (root ? pathname === item.href : pathname.startsWith(item.href)) : false;
          const Icon = item.icon;
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors",
                  active ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted",
                )}
              >
                <Icon className="size-4.5 shrink-0" aria-hidden />
                {item.label}
                {item.need === "admin" && (
                  <span className="ml-auto hidden rounded-full bg-violet-soft px-2 py-0.5 text-[0.6875rem] font-semibold text-violet lg:inline">admin</span>
                )}
              </Link>
            </li>
          );
        })}
    </ul>
  );
}

function ActiveNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const { user } = useSession();
  const visible = items.filter((i) => hasAccess(user?.role, i.need));
  const active = pathname ? (visible.filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null) : null;
  return (
    <>
      <div className="lg:hidden">
        <SectionSelect links={visible} active={active} label="Bo'lim" />
      </div>
      <div className="hidden lg:block">
        <NavList items={items} pathname={pathname} role={user?.role} />
      </div>
    </>
  );
}

/** Section menu for a staff area: sidebar card on desktop, scrolling pill row on phones (same as Sozlamalar). */
export function StaffNav({ area, suspended }: { area: "admin" | "librarian"; suspended?: boolean }) {
  const items = area === "admin" ? ADMIN_NAV : LIBRARIAN_NAV;
  return (
    <nav aria-label={area === "admin" ? "Boshqaruv bo'limlari" : "Kutubxonachi bo'limlari"} className="min-w-0 rounded-panel bg-surface p-2 shadow-card lg:sticky lg:top-6">
      {suspended ? <NavList items={items} pathname={null} /> : <ActiveNav items={items} />}
      {!suspended && <RoleBadge />}
    </nav>
  );
}

function RoleBadge() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <p className="mt-1 hidden items-center gap-2 border-t border-border px-3.5 pt-3 pb-2 text-[0.8125rem] text-muted lg:flex">
      <Flame className="size-4 text-primary" aria-hidden />
      {ROLE_LABEL[user.role]} · @{user.username}
    </p>
  );
}

/** Shows children only to the given staff role; others get a "no access" card (the backend would answer 403). */
export function RequireRole({ need, children }: { need: StaffNeed; children: ReactNode }) {
  const { user } = useSession();
  if (hasAccess(user?.role, need)) return children;
  const text =
    need === "admin"
      ? "Bu bo'lim faqat administratorlar uchun."
      : need === "librarian"
        ? "Bu bo'lim faqat kutubxonachilar uchun."
        : "Bu bo'lim faqat administratorlar va platforma moderatorlari uchun.";
  return (
    <EmptyState
      icon={<ShieldOff />}
      title="Ruxsat yo'q"
      description={text}
      action={
        <ButtonLink href="/" variant="secondary">
          Bosh sahifaga
        </ButtonLink>
      }
    />
  );
}
