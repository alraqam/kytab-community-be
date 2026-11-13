"use client";

import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { HeroSurface } from "@/components/layout/hero";
import { AvatarStack, BookCover, Card, ClubAvatar, Tag, Textarea } from "@/components/ui";
import type { ClubCard } from "@/lib/api";
import { CLUB_TYPE_LABEL, languageLabel } from "@/lib/clubs/labels";
import { formatRelative } from "@/lib/format";
import { UserAvatar } from "@/components/social/user-avatar";

interface InviteCardProps {
  inviterName: string | null;
  /** Opens the inviter's profile from the avatar. */
  inviter?: { id: number; username: string | null } | null;
  sentAt: string | null;
  club: ClubCard;
  progress?: { current: number; total: number } | null;
  memberNames?: string[];
  question?: string | null;
  answer?: string;
  onAnswer?(value: string): void;
  /** Buttons row (left) and the note on the right ("Taklif 12 kundan keyin tugaydi"). */
  actions: ReactNode;
  aside?: ReactNode;
  /** Replaces the body when the invite cannot be used (expired, revoked…). */
  notice?: ReactNode;
}

/** 06 Klubga taklif (K-Invite): who invited you, the club, its current book, the join question. */
export function InviteCard({ inviterName, inviter, sentAt, club, progress, memberNames = [], question, answer = "", onAnswer, actions, aside, notice }: InviteCardProps) {
  const book = club.current_book;
  const lang = languageLabel(club.language_codes) || club.language;

  return (
    <div className="flex flex-col gap-6">
      {inviterName && (
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-base text-muted sm:text-[1.0625rem]">
          <UserAvatar userId={inviter?.id} username={inviter?.username} name={inviterName} size="md" />
          <span>
            <b className="font-semibold text-ink">{inviterName}</b> sizni klubga taklif qildi
            {sentAt && <> · {formatRelative(sentAt)}</>}
          </span>
        </p>
      )}

      <Card padding="none" className="overflow-hidden">
        <HeroSurface className="flex flex-col gap-5 px-6 py-7 sm:flex-row sm:items-center sm:gap-8 sm:px-10 sm:py-10">
          <ClubAvatar name={club.name} src={club.cover} tone={club.cover_tone ?? undefined} size="lg" className="sm:size-32 sm:rounded-[2rem] sm:text-4xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <Tag tone="hero" size="sm" icon={club.club_type !== "public" ? <Lock className="size-3" /> : undefined}>
                {CLUB_TYPE_LABEL[club.club_type]} klub
              </Tag>
              <Tag tone="hero" size="sm">
                {club.member_count} a&apos;zo
              </Tag>
              {lang && (
                <Tag tone="hero" size="sm">
                  {lang}
                </Tag>
              )}
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">{club.name}</h1>
            {club.description && <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-white/90 sm:text-base">{club.description}</p>}
          </div>
        </HeroSurface>

        <div className="flex flex-col gap-6 px-5 py-6 sm:px-10 sm:py-8">
          {book && (
            <div className="flex items-center gap-4 rounded-panel bg-surface-muted/70 px-4 py-4 sm:px-5">
              <BookCover title={book.title} src={book.cover_url} size="xs" className="h-[4.5rem] w-12" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-wide text-primary uppercase">Hozir o&apos;qilmoqda</p>
                <p className="truncate text-[1.0625rem] font-semibold text-ink">{book.title}</p>
                <p className="truncate text-sm text-muted">
                  {[book.author, progress ? `${progress.current}-bosqich, ${progress.total} bosqichdan` : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              {memberNames.length > 0 && <AvatarStack names={memberNames} className="hidden sm:inline-flex" />}
            </div>
          )}

          {notice ?? (
            <>
              {question && onAnswer && (
                <Textarea
                  label={
                    <span className="text-base">
                      Klub savoli: <span className="font-medium text-text">{question}</span>
                    </span>
                  }
                  placeholder="Javobingiz faqat klub egasi va moderatorlarga ko'rinadi"
                  value={answer}
                  onChange={(e) => onAnswer(e.target.value)}
                  maxLength={500}
                  rows={3}
                />
              )}
              <div className="flex flex-wrap items-center gap-3">
                {actions}
                {aside && <span className="ml-auto text-[0.9375rem] text-muted">{aside}</span>}
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
