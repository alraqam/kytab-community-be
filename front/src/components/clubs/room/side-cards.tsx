"use client";

import { BookCheck, CalendarDays, ChevronRight, MessagesSquare, Settings2, Vote } from "lucide-react";
import Link from "next/link";
import { Card, Tag } from "@/components/ui";
import { api, type GetClubEvent, type GetVotingPoll } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { dateTile, formatUntil, formatWeekdayTime } from "@/lib/format";
import { RsvpButtons, useRsvps } from "./rsvp";
import { useClubRoom } from "./room-provider";

/** Violet date tile: "16 / NOY". */
export function DateTile({ date, size = "md", className }: { date: string; size?: "md" | "lg"; className?: string }) {
  const t = dateTile(date);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 flex-col items-center justify-center rounded-2xl bg-violet text-on-dark",
        size === "lg" ? "size-24 rounded-[1.6rem] sm:size-32" : "size-14",
        className,
      )}
    >
      <span className={cn("leading-none font-bold", size === "lg" ? "text-4xl sm:text-5xl" : "text-xl")}>{t.day}</span>
      <span className={cn("font-semibold tracking-wide", size === "lg" ? "mt-1 text-sm" : "text-[0.625rem]")}>{t.month}</span>
    </span>
  );
}

/** Next event on K-Club, with RSVP. */
export function EventCard({ event }: { event: GetClubEvent }) {
  const room = useClubRoom();
  const rsvp = useRsvps(room.clubId, event.id);
  const href = `/davra/${room.clubId}/uchrashuvlar/${event.id}`;
  return (
    <Card tone="violet" padding="md">
      <Link href={href} className="group flex items-start gap-4">
        <DateTile date={event.start_at} />
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-semibold text-ink group-hover:text-violet">{event.title}</h3>
          <p className="mt-1 text-sm text-muted">
            {formatWeekdayTime(event.start_at)}
            {event.location_text && ` · ${event.location_text}`}
          </p>
        </div>
      </Link>
      <RsvpButtons className="mt-5" value={rsvp.mine} onChange={rsvp.answer} disabled={rsvp.loading} />
      <p className="mt-3 text-sm text-violet">{rsvp.countOf("yes")} kishi boradi</p>
    </Card>
  );
}

/** Active poll on K-Club: candidates with bars, the user's vote marked "siz". */
export function PollCard({ poll }: { poll: GetVotingPoll }) {
  const room = useClubRoom();
  const { user } = useSession();
  const results = useQuery(() => api.activities.pollResults(room.clubId, poll.id), [room.clubId, poll.id]);
  const votes = useQuery(() => api.activities.votes(room.clubId, poll.id), [room.clubId, poll.id]);
  const details = useQuery(() => api.activities.pollDetails(room.clubId, poll.id), [room.clubId, poll.id]);
  const mine = votes.data?.find((v) => v.user_id === user?.id)?.candidate_id;
  const rows = [...(results.data ?? [])].sort((a, b) => b.vote_count - a.vote_count);
  const max = Math.max(1, ...rows.map((r) => r.vote_count));

  return (
    <Card padding="md">
      <Link href={`/davra/${room.clubId}/sorovnoma`} className="group block">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-ink group-hover:text-primary">{details.data?.title ?? "Keyingi kitob?"}</h3>
          <Tag size="xs" tone="violet">
            {formatUntil(poll.closes_at)}
          </Tag>
        </div>
        <ul className="mt-4 flex flex-col gap-3.5">
          {rows.map((r) => (
            <li key={r.candidate_id}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className={cn("min-w-0 truncate", r.candidate_id === mine ? "font-semibold text-ink" : "text-text")}>
                  {r.work_title}
                  {r.candidate_id === mine && " · siz"}
                </span>
                <span className="shrink-0 font-semibold text-ink">{r.vote_count}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                <div
                  className={cn("h-full rounded-full", r.candidate_id === mine ? "bg-violet" : "bg-violet-muted")}
                  style={{ width: `${(r.vote_count / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
          {results.data && rows.length === 0 && <li className="text-sm text-muted">Hali nomzod yo&apos;q — kitob taklif qiling.</li>}
        </ul>
      </Link>
    </Card>
  );
}

/** Links to the club's sections (not in the design; keeps every page one click away). */
export function SectionLinks() {
  const room = useClubRoom();
  const base = `/davra/${room.clubId}`;
  const links = [
    { href: `${base}/muhokamalar`, label: "Muhokamalar", icon: MessagesSquare },
    { href: `${base}/uchrashuvlar`, label: "Uchrashuvlar", icon: CalendarDays },
    { href: `${base}/sorovnoma`, label: "So'rovnomalar", icon: Vote },
    { href: `${base}/tarix`, label: "O'qilgan kitoblar", icon: BookCheck },
    ...(room.isManager ? [{ href: `${base}/azolar`, label: "Klubni boshqarish", icon: Settings2 }] : []),
  ];
  return (
    <Card padding="sm">
      <nav aria-label="Klub bo'limlari">
        <ul className="flex flex-col">
          {links.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[0.9375rem] font-semibold text-ink transition-colors hover:bg-surface-muted">
                <Icon className="size-4.5 text-primary" aria-hidden />
                <span className="flex-1">{label}</span>
                <ChevronRight className="size-4 text-subtle" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Card>
  );
}
