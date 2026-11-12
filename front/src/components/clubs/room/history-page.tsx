"use client";

import { BookCheck, Check, ChevronRight, MessageSquare } from "lucide-react";
import Link from "next/link";
import { BookCover, ButtonLink, Card, EmptyState, Tag } from "@/components/ui";
import { api, type GetReadingSession } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { getParts, MONTHS, formatUntil } from "@/lib/format";
import { authorsOf } from "./book-picker";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";

/** "2026, avgust–sentyabr" */
function period(s: GetReadingSession): string {
  const a = getParts(s.created_at);
  const b = getParts(s.completed_at ?? s.deadline);
  if (a.year === b.year) return a.month === b.month ? `${a.year}, ${MONTHS[a.month]}` : `${a.year}, ${MONTHS[a.month]}–${MONTHS[b.month]}`;
  return `${MONTHS[a.month]} ${a.year} – ${MONTHS[b.month]} ${b.year}`;
}

interface HistoryItem {
  session: GetReadingSession;
  author: string | null;
  cover: string | null;
  finishedBy: number;
  threads: number;
}

async function loadHistory(clubId: number) {
  const [sessions, events] = await Promise.all([api.sessions.list(clubId), api.activities.allEvents(clubId).catch(() => [])]);
  const done = sessions.filter((s) => s.status === "completed");
  const items = await Promise.all(
    done.map<Promise<HistoryItem>>(async (s) => {
      const [work, progress, milestones] = await Promise.all([
        api.works.get(s.work_id).catch(() => null),
        api.sessions.membersProgress(clubId, s.id).catch(() => []),
        api.sessions.milestones(clubId, s.id).catch(() => []),
      ]);
      const counts = await Promise.all(milestones.map((m) => api.threads.forMilestone(clubId, s.id, m.id).then((t) => t.length).catch(() => 0)));
      return {
        session: s,
        author: work ? authorsOf(work) : null,
        cover: work?.cover_url ?? null,
        finishedBy: progress.filter((p) => p.is_finished).length,
        threads: counts.reduce((a, b) => a + b, 0),
      };
    }),
  );
  const pastEvents = events.filter((e) => new Date(e.end_at).getTime() < Date.now()).length;
  return { items, pastEvents };
}

/** 12 O'qilgan kitoblar (K-History), without the club rating and quotes. */
export function HistoryPage() {
  return (
    <RoomPage>
      <History />
    </RoomPage>
  );
}

function History() {
  const room = useClubRoom();
  const data = useQuery(() => (room.isMember ? loadHistory(room.clubId) : Promise.resolve(null)), [room.clubId, room.isMember]);
  if (!room.isMember) return null;

  const items = data.data?.items ?? [];
  const read = room.read;
  const stats = [
    { label: "kitob", value: items.length },
    { label: "muhokama", value: items.reduce((a, b) => a + b.threads, 0) },
    { label: "uchrashuv", value: data.data?.pastEvents ?? 0, accent: true },
  ];
  const mine = room.position.index >= 0 && read ? read.milestones[room.position.index] : null;

  return (
    <>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">O&apos;qilgan kitoblar</h1>
        <div className="flex gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className={s.accent ? "rounded-2xl bg-violet-soft px-4 py-2.5 text-center" : "rounded-2xl bg-surface px-4 py-2.5 text-center shadow-card"}>
              <p className={s.accent ? "text-xl font-bold text-violet" : "text-xl font-bold text-ink"}>{data.data ? s.value : "…"}</p>
              <p className="text-xs text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      {read && (
        <Link href={`/davra/${room.clubId}`} className="mt-6 flex items-center gap-4 rounded-card bg-primary-soft px-5 py-4 transition-colors hover:bg-primary-soft-hover">
          <BookCover title={read.work?.canonical_title ?? read.session.work_title ?? "Kitob"} src={read.work?.cover_url} size="xs" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.6875rem] font-bold tracking-wider text-primary uppercase">Hozir</p>
            <p className="truncate font-semibold text-ink">{read.work?.canonical_title ?? read.session.work_title}</p>
            <p className="truncate text-sm text-muted">
              {[read.work ? authorsOf(read.work) : null, mine?.label, formatUntil(read.session.deadline)].filter(Boolean).join(" · ")}
            </p>
          </div>
          <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden />
        </Link>
      )}

      <div className="mt-6 flex flex-col gap-4">
        {data.loading && !data.data
          ? Array.from({ length: 3 }, (_, i) => <div key={i} className="h-44 animate-pulse rounded-card bg-surface shadow-card" />)
          : items.map((it) => (
              <Card key={it.session.id} padding="md" className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <BookCover title={it.session.work_title ?? "Kitob"} author={it.author} src={it.cover} size="md" className="self-start" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-semibold text-ink">{it.session.work_title}</h2>
                  <p className="mt-0.5 text-sm text-muted">{[it.author, period(it.session)].filter(Boolean).join(" · ")}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Tag size="xs" tone="success" icon={<Check className="size-3" />}>
                      {it.finishedBy} kishi tugatdi
                    </Tag>
                    <Tag size="xs" tone="primary">
                      {it.threads} mavzu
                    </Tag>
                  </div>
                </div>
                <ButtonLink href={`/davra/${room.clubId}/muhokamalar?sessiya=${it.session.id}`} variant="soft" leftIcon={<MessageSquare className="size-4" />} className="self-start sm:self-center">
                  Muhokamalar arxivi
                </ButtonLink>
              </Card>
            ))}
        {data.data && items.length === 0 && (
          <EmptyState icon={<BookCheck />} title="Hali tugatilgan kitob yo'q" description="Birinchi kitob tugagach, u muhokamalari bilan shu yerda saqlanadi." />
        )}
      </div>
    </>
  );
}
