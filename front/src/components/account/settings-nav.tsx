"use client";

import { Bell, Database, FileText, KeyRound, Lock, LogOut, ShieldCheck, TriangleAlert, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SectionSelect } from "@/components/ui";
import { LogoutModal } from "./logout-modal";
import { staffLinks } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";

export const SETTINGS_NAV = [
  { href: "/sozlamalar", label: "Profil", icon: User },
  { href: "/sozlamalar/akkaunt", label: "Akkaunt va parol", icon: KeyRound },
  { href: "/sozlamalar/xavfsizlik", label: "Xavfsizlik", icon: ShieldCheck },
  { href: "/sozlamalar/maxfiylik", label: "Maxfiylik", icon: Lock },
  { href: "/sozlamalar/bildirishnomalar", label: "Bildirishnomalar", icon: Bell },
  { href: "/sozlamalar/hujjatlar", label: "Huquqiy hujjatlar", icon: FileText },
  { href: "/sozlamalar/malumotlar", label: "Ma'lumotlarim", icon: Database },
  { href: "/sozlamalar/xavfli-hudud", label: "Xavfli hudud", icon: TriangleAlert, danger: true },
] as const;

function NavList({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-col lg:overflow-visible">
      {SETTINGS_NAV.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;
        const danger = "danger" in item && item.danger;
        return (
          <li key={item.href} className="shrink-0">
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors",
                active
                  ? danger
                    ? "bg-danger-soft text-danger"
                    : "bg-primary-soft text-primary"
                  : danger
                    ? "text-danger hover:bg-danger-soft"
                    : "text-ink hover:bg-surface-muted",
              )}
            >
              <Icon className="size-4.5 shrink-0" aria-hidden />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveNav() {
  const pathname = usePathname();
  return (
    <>
      <div className="lg:hidden">
        <SectionSelect links={[...SETTINGS_NAV]} active={pathname} label="Sozlamalar bo'limi" />
      </div>
      <div className="hidden lg:block">
        <NavList pathname={pathname} />
      </div>
    </>
  );
}

/** Settings section menu: a sidebar card on desktop, a scrolling pill row on phones (K-Settings style). */
export function SettingsNav({ suspended }: { suspended?: boolean }) {
  return (
    <nav aria-label="Sozlamalar bo'limlari" className="min-w-0 rounded-panel bg-surface p-2 shadow-card lg:sticky lg:top-6">
      {suspended ? <NavList pathname={null} /> : <ActiveNav />}
      <StaffLinks />
      <LogoutButton />
    </nav>
  );
}

/** "Chiqish": signs out on this device (the header avatar now opens the profile). */
function LogoutButton() {
  const { status } = useSession();
  const [open, setOpen] = useState(false);
  if (status !== "authenticated") return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 hidden w-full items-center gap-2.5 rounded-xl border-t border-border px-3.5 pt-3 pb-2.5 text-[0.9375rem] font-semibold text-muted transition-colors hover:text-danger lg:flex"
      >
        <LogOut className="size-4.5 shrink-0" aria-hidden />
        Chiqish
      </button>
      <LogoutModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Staff sections (admin console, moderation queue, librarian queue) for staff accounts. */
function StaffLinks() {
  const { user } = useSession();
  const links = staffLinks(user?.role);
  if (!links.length) return null;
  return (
    <div className="mt-1 border-t border-border pt-2">
      <p className="px-3.5 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Xodimlar</p>
      <ul className="flex flex-wrap gap-1 lg:flex-col">
        {links.map((l) => (
          <li key={l.href} className="shrink-0">
            <Link href={l.href} className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[0.9375rem] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-surface-muted">
              <ShieldCheck className="size-4.5 shrink-0" aria-hidden />
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
