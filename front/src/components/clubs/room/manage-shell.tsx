"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";

/** Owner/moderator pages (K-Members, K-Schedule, K-Settings, reports): the section tabs (the back link above names the club). */
export function ManageShell({ children }: { children: ReactNode }) {
  const room = useClubRoom();
  return (
    <RoomPage access="manager" width="default">
      {room.isManager && (
        <>
          <ManageHeader />
          <div className="mt-8">{children}</div>
        </>
      )}
    </RoomPage>
  );
}

function ManageHeader() {
  const room = useClubRoom();
  const pathname = usePathname();
  const base = `/davra/${room.clubId}`;
  const tabs = [
    { href: `${base}/azolar`, label: "A'zolar" },
    { href: `${base}/jadval`, label: "O'qish jadvali" },
    ...(room.isOwner ? [{ href: `${base}/sozlamalar`, label: "Sozlamalar" }] : []),
    { href: `${base}/shikoyatlar`, label: "Shikoyatlar" },
  ];
  return (
    <nav aria-label="Boshqaruv bo'limlari" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1.5 shadow-card [scrollbar-width:none]">
        {tabs.map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
                active ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted",
              )}
            >
              {t.label}
            </Link>
          );
        })}
    </nav>
  );
}
