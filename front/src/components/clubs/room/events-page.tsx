"use client";

import { CalendarDays, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, EmptyState, Tag } from "@/components/ui";
import { api, type GetClubEvent } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { formatDate, formatWeekday } from "@/lib/format";
import { localTime } from "@/lib/clubs/time-zone";
import { useNow } from "@/lib/clubs/use-now";
import { EventFormModal } from "./event-form-modal";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";
import { DateTile } from "./side-cards";

/** Club events (our design): upcoming and past, "Yangi uchrashuv" for owner/moderators. `?yangi=1` opens the form. */
export function EventsPage() {
  return (
    <RoomPage>
      <Events />
    </RoomPage>
  );
}

function Events() {
  const room = useClubRoom();
  const router = useRouter();
  const params = useSearchParams();
  const [creating, setCreating] = useState(params.get("yangi") === "1");
  const events = useQuery(() => (room.canView ? api.activities.allEvents(room.clubId) : Promise.resolve([])), [room.clubId, room.canView]);
  const now = useNow();
  if (!room.canView) return null;

  const list = events.data ?? [];
  const upcoming = list.filter((e) => new Date(e.end_at).getTime() >= now).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const past = list.filter((e) => new Date(e.end_at).getTime() < now).sort((a, b) => b.start_at.localeCompare(a.start_at));

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">Uchrashuvlar</h1>
          <p className="mt-2 text-[0.9375rem] text-muted">Vaqtlar sizning mintaqangizda ko&apos;rsatiladi.</p>
        </div>
        {room.isManager && (
          <Button size="lg" leftIcon={<Plus className="size-4" />} onClick={() => setCreating(true)} className="self-start sm:self-auto">
            Yangi uchrashuv
          </Button>
        )}
      </div>

      {events.loading && !events.data ? (
        <div className="mt-8 h-28 animate-pulse rounded-card bg-violet-soft" />
      ) : list.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={<CalendarDays />}
          title="Hali uchrashuv yo'q"
          description={room.isManager ? "Onlayn yoki jonli suhbat belgilang — a'zolar javob beradi." : "Moderatorlar uchrashuv belgilaganda bu yerda ko'rasiz."}
        />
      ) : (
        <>
          <EventList title="Oldinda" events={upcoming} empty="Yaqin orada uchrashuv yo'q." />
          {past.length > 0 && <EventList title="O'tgan" events={past} muted />}
        </>
      )}

      <EventFormModal
        open={creating}
        onClose={() => setCreating(false)}
        clubId={room.clubId}
        onSaved={(e) => {
          setCreating(false);
          if (e) router.push(`/davra/${room.clubId}/uchrashuvlar/${e.id}`);
        }}
      />
    </>
  );
}

function EventList({ title, events, empty, muted }: { title: string; events: GetClubEvent[]; empty?: string; muted?: boolean }) {
  const room = useClubRoom();
  return (
    <section className="mt-8" aria-label={title}>
      <h2 className="mb-3 text-lg font-semibold text-ink">{title}</h2>
      {events.length === 0 && empty && <p className="rounded-card bg-surface-muted px-5 py-4 text-sm text-muted">{empty}</p>}
      <ul className="flex flex-col gap-3">
        {events.map((e) => (
          <li key={e.id}>
            <Link
              href={`/davra/${room.clubId}/uchrashuvlar/${e.id}`}
              className={cn("flex items-center gap-4 rounded-card p-4 shadow-card transition-shadow hover:shadow-pop sm:p-5", muted ? "bg-surface" : "bg-violet-soft")}
            >
              <DateTile date={e.start_at} className={muted ? "bg-violet-soft text-violet" : undefined} />
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-ink">{e.title}</h3>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
                  <span>
                    {formatWeekday(e.start_at)}, {formatDate(e.start_at)} · {localTime(e.start_at)}
                  </span>
                  {e.location_text && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden />
                      {e.location_text}
                    </span>
                  )}
                </p>
              </div>
              {e.meeting_url && !muted && (
                <Tag size="xs" tone="outline" className="hidden sm:inline-flex">
                  Onlayn
                </Tag>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
