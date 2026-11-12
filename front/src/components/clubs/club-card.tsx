"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover, Card, ClubAvatar } from "@/components/ui";
import type { ClubCard as ClubCardData, ClubRelation } from "@/lib/api";
import { cn } from "@/lib/cn";
import { clubMeta } from "@/lib/clubs/labels";
import { JoinButton } from "./join-button";

/** Club card from K-Discover / K-Catalog: mark, name, meta, current book, action. */
export function ClubCard({ club, relation: initial, className }: { club: ClubCardData; relation: ClubRelation; className?: string }) {
  const [relation, setRelation] = useState(initial);
  const book = club.current_book;

  return (
    <Card
      className={cn(
        "group relative flex min-w-0 flex-col gap-5 transition-shadow hover:shadow-pop has-[a[data-card-link]:focus-visible]:outline-3 has-[a[data-card-link]:focus-visible]:outline-[var(--c-focus)]",
        className,
      )}
    >
      <div className="flex items-center gap-4">
        <ClubAvatar name={club.name} src={club.cover} tone={club.cover_tone ?? undefined} size="md" className="sm:size-[4.25rem]" />
        <div className="min-w-0">
          {/* The link covers the whole card (after:inset-0), so clicking anywhere opens the club. */}
          <Link
            href={`/davra/${club.id}`}
            data-card-link
            className="flex items-center gap-1.5 text-lg font-semibold text-ink group-hover:text-primary focus-visible:outline-none sm:text-[1.3rem] after:absolute after:inset-0 after:rounded-card after:content-['']"
          >
            {club.club_type !== "public" && <Lock className="size-4 shrink-0 text-muted" aria-label="Yopiq klub" />}
            <span className="truncate">{club.name}</span>
          </Link>
          <p className="mt-0.5 truncate text-[0.9375rem] text-muted">{clubMeta(club)}</p>
        </div>
      </div>

      <div className="flex min-h-[5.5rem] items-center gap-4 rounded-panel bg-surface-muted/70 px-4 py-3">
        {book ? (
          <>
            <BookCover title={book.title} src={book.cover_url} size="xs" className="h-16 w-11" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-muted">Hozir o&apos;qilmoqda</p>
              <p className="truncate text-[0.9375rem] font-semibold text-ink">{book.title}</p>
              {book.author && <p className="truncate text-sm text-muted">{book.author}</p>}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">Keyingi kitob hali tanlanmagan</p>
        )}
      </div>

      <div className="relative z-10 mt-auto">
        <JoinButton club={club} relation={relation} onJoined={setRelation} block />
      </div>
    </Card>
  );
}

export function ClubCardSkeleton() {
  return <Card className="h-[17.5rem] animate-pulse bg-surface-sunken/60 shadow-none" />;
}
