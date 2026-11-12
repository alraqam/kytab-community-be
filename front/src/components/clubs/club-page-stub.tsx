"use client";

import { Hammer, Lock } from "lucide-react";
import { Container, PageShell } from "@/components/layout";
import { BookCover, EmptyState, Tag } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { CLUB_TYPE_LABEL, languageLabel } from "@/lib/clubs/labels";
import { ClubNotFound } from "./club-not-found";
import { JoinButton } from "./join-button";

/**
 * /davra/[clubId] until the full club page (K-Club) in phase 3:
 * the club header with the join action, or "Klub topilmadi".
 */
export function ClubPageStub({ clubId }: { clubId: number }) {
  const { status } = useSession();
  const club = useQuery(() => (Number.isFinite(clubId) ? api.clubs.get(clubId) : Promise.reject(new ApiError(404, "Club not found"))), [clubId, status]);
  const relation = useQuery(() => (status === "authenticated" ? api.clubs.relation(clubId) : Promise.resolve("none" as const)), [clubId, status]);

  if (club.loading && !club.data) {
    return (
      <PageShell hero={<div className="h-72" />}>
        <span className="sr-only">Yuklanmoqda…</span>
      </PageShell>
    );
  }

  if (!club.data) {
    return (
      <PageShell>
        <Container className="pt-6 sm:pt-10">
          <ClubNotFound />
        </Container>
      </PageShell>
    );
  }

  const c = club.data;
  const lang = languageLabel(c.language_codes) || c.language;
  return (
    <PageShell
      hero={
        <Container className="flex flex-col gap-8 pt-6 pb-12 sm:flex-row sm:items-center sm:pt-10 sm:pb-16">
          {c.current_book && <BookCover title={c.current_book.title} author={c.current_book.author} size="lg" className="hidden sm:block" />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-2">
              <Tag tone="hero" icon={c.club_type !== "public" ? <Lock className="size-3" /> : undefined}>
                {CLUB_TYPE_LABEL[c.club_type]} klub
              </Tag>
              {lang && <Tag tone="hero">{lang}</Tag>}
              <Tag tone="hero">{c.member_count} a&apos;zo</Tag>
            </div>
            <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-6xl">{c.name}</h1>
            {c.description && <p className="mt-4 max-w-2xl text-base text-white/90 sm:text-lg">{c.description}</p>}
          </div>
          {relation.data && (
            <div className="shrink-0">
              <JoinButton club={c} relation={relation.data} onJoined={() => relation.reload()} size="lg" redirectOnJoin={false} />
            </div>
          )}
        </Container>
      }
    >
      <Container className="pt-8 sm:pt-12">
        <EmptyState icon={<Hammer />} title="Klub sahifasi tayyorlanmoqda" description="Klub sayohati, muhokamalar va uchrashuvlar 3-bosqichda quriladi." />
      </Container>
    </PageShell>
  );
}
