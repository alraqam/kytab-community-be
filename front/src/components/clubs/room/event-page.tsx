"use client";

import { CalendarDays, Link2, MapPin, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, DropdownMenu, EmptyState, Modal, Select, Tag, useToast } from "@/components/ui";
import { api, ApiError, type GetClubEvent, type RSVPStatus } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { usePeople } from "@/lib/clubs/people";
import { useNow } from "@/lib/clubs/use-now";
import { browserZone, gmtLabel, localTime, zoneLabel } from "@/lib/clubs/time-zone";
import { formatDate, formatWeekday } from "@/lib/format";
import { EventFormModal } from "./event-form-modal";
import { RsvpButtons, useRsvps } from "./rsvp";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";
import { DateTile } from "./side-cards";
import { UserAvatar } from "@/components/social/user-avatar";

const REMINDERS = [
  { value: "", label: "Eslatmasin" },
  { value: "15", label: "15 daqiqa oldin" },
  { value: "60", label: "1 soat oldin" },
  { value: "180", label: "3 soat oldin" },
  { value: "1440", label: "1 kun oldin" },
];

const RSVP_NOTE: Record<RSVPStatus, string> = { yes: "boradi", maybe: "balki", no: "bormaydi" };
/** The meeting link opens this long before the start. */
const JOIN_EARLY_MS = 15 * 60_000;

/** 10 Uchrashuv (K-Event): RSVP, who is going, reminder. No agenda block and no ICS button. */
export function EventPage({ eventId }: { eventId: number }) {
  const room = useClubRoom();
  return (
    <RoomPage back={{ href: `/davra/${room.clubId}/uchrashuvlar`, label: "Uchrashuvlar" }} width="default">
      {room.canView && <EventView eventId={eventId} />}
    </RoomPage>
  );
}

function EventView({ eventId }: { eventId: number }) {
  const room = useClubRoom();
  const router = useRouter();
  const toast = useToast();
  const event = useQuery(
    () => (Number.isFinite(eventId) ? api.activities.event(room.clubId, eventId) : Promise.reject(new ApiError(404, "Not found"))),
    [room.clubId, eventId],
  );
  const rsvp = useRsvps(room.clubId, eventId);
  const members = useQuery(() => api.clubs.members(room.clubId).catch(() => []), [room.clubId]);
  const name = usePeople(rsvp.rows.map((r) => r.user_id));
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const now = useNow(30_000);

  if (event.error && !event.data) {
    return <EmptyState icon={<CalendarDays />} title="Uchrashuv topilmadi" description="U bekor qilingan yoki boshqa klubga tegishli bo'lishi mumkin." />;
  }
  const e = event.data;
  if (!e) return <div className="h-64 animate-pulse rounded-card bg-violet-soft" />;

  const start = new Date(e.start_at).getTime();
  const end = new Date(e.end_at).getTime();
  const past = end < now;
  const canJoin = !!e.meeting_url && now >= start - JOIN_EARLY_MS && now <= end;
  const zone = browserZone();
  const sameZone = gmtLabel(e.start_at, zone) === gmtLabel(e.start_at, e.timezone);
  const going = rsvp.rows.filter((r) => r.response !== "no").sort((a, b) => (a.response === b.response ? 0 : a.response === "yes" ? -1 : 1));
  const shown = showAll ? going : going.slice(0, 5);
  const roleOf = (userId: number) => members.data?.find((m) => m.user_id === userId)?.role;

  async function remove(target: GetClubEvent) {
    setBusy(true);
    try {
      await api.activities.deleteEvent(room.clubId, target.id);
      toast.success("Uchrashuv bekor qilindi");
      router.push(`/davra/${room.clubId}/uchrashuvlar`);
    } catch (err) {
      toast.error("Bekor qilib bo'lmadi", authErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <section className="relative isolate overflow-hidden rounded-card bg-violet-soft px-5 py-7 sm:px-10 sm:py-10">
        <span aria-hidden className="pointer-events-none absolute -top-28 -right-16 -z-10 size-96 rounded-full border-[4rem] border-violet-muted/30" />
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
          <DateTile date={e.start_at} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-2">
              <Tag size="xs" tone="outline">
                {e.meeting_url ? "Onlayn uchrashuv" : "Jonli uchrashuv"}
              </Tag>
              {past && (
                <Tag size="xs" tone="neutral">
                  O&apos;tgan
                </Tag>
              )}
            </div>
            <h1 className="mt-3 text-3xl leading-tight font-bold tracking-tight text-ink sm:text-[2.75rem]">{e.title}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.9375rem] font-semibold text-violet">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4" aria-hidden />
                {formatWeekday(e.start_at)}, {formatDate(e.start_at)} · {localTime(e.start_at)}–{localTime(e.end_at)}
              </span>
              {e.location_text && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4" aria-hidden />
                  {e.location_text}
                </span>
              )}
            </p>
            <p className="mt-2 text-[0.8125rem] text-muted">
              {zoneLabel(e.timezone)} vaqti ({gmtLabel(e.start_at, e.timezone)}).{" "}
              {sameZone
                ? `Sizning vaqtingiz ham ${localTime(e.start_at, e.timezone)} — qurilmangiz shu mintaqada.`
                : `Siz uchun ${localTime(e.start_at)} (${gmtLabel(e.start_at, zone)}).`}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-2 lg:items-center">
            <div className="flex items-center gap-2">
              {e.meeting_url && !past &&
                (canJoin ? (
                  <a
                    href={e.meeting_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-12 items-center gap-2 rounded-full bg-violet px-6 font-semibold text-on-dark hover:opacity-90"
                  >
                    <Link2 className="size-4" aria-hidden />
                    Uchrashuvga qo&apos;shilish
                  </a>
                ) : (
                  <span aria-disabled className="inline-flex h-12 cursor-not-allowed items-center gap-2 rounded-full bg-violet-muted px-6 font-semibold text-on-dark">
                    <Link2 className="size-4" aria-hidden />
                    Uchrashuvga qo&apos;shilish
                  </span>
                ))}
              {room.isManager && (
                <DropdownMenu
                  items={[
                    { label: "Tahrirlash", icon: <Pencil className="size-4" />, onSelect: () => setEditing(true) },
                    { label: "Bekor qilish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setConfirmDelete(true) },
                  ]}
                  trigger={(props) => (
                    <Button {...props} variant="white" size="icon" aria-label="Uchrashuv amallari">
                      <MoreHorizontal className="size-4" />
                    </Button>
                  )}
                />
              )}
            </div>
            {e.meeting_url && !past && !canJoin && <p className="text-xs text-violet">Havola boshlanishidan 15 daqiqa oldin ochiladi</p>}
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-6">
          {!past && room.isMember && (
            <Card padding="md" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold text-ink">Borasizmi?</h2>
                <p className="text-sm text-muted">Javobingizni istalgan payt o&apos;zgartirish mumkin</p>
              </div>
              <RsvpButtons value={rsvp.mine} onChange={rsvp.answer} disabled={rsvp.loading} />
            </Card>
          )}
          <Card padding="lg">
            <h2 className="text-lg font-semibold text-ink">Nimani muhokama qilamiz</h2>
            <p className="mt-3 text-[0.9375rem] leading-relaxed whitespace-pre-line text-text">{e.description || "Tavsif qo'shilmagan."}</p>
          </Card>
        </div>

        <aside className="flex flex-col gap-6">
          <Card padding="md">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-semibold text-ink">Kim boradi</h2>
              <span className="text-xs text-muted">
                {rsvp.countOf("yes")} boradi · {rsvp.countOf("maybe")} balki
              </span>
            </div>
            <ul className="mt-4 flex flex-col gap-3">
              {shown.map((r) => {
                const role = roleOf(r.user_id);
                const note = [role === "club_owner" ? "egasi" : role === "club_moderator" ? "moderator" : null, RSVP_NOTE[r.response]].filter(Boolean).join(" · ");
                return (
                  <li key={r.id} className="flex items-center gap-3">
                    <UserAvatar userId={r.user_id} username={r.username} name={name(r.user_id, r.username)} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{name(r.user_id, r.username)}</p>
                      <p className={cn("text-xs", r.response === "yes" ? "text-muted" : "text-subtle")}>{note}</p>
                    </div>
                  </li>
                );
              })}
              {going.length === 0 && <li className="text-sm text-muted">Hali hech kim javob bermagan.</li>}
            </ul>
            {going.length > 5 && (
              <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-4 text-sm font-semibold text-primary hover:underline">
                {showAll ? "Kamroq ko'rsatish" : "Hammasini ko'rish"}
              </button>
            )}
          </Card>
          {!past && <ReminderCard eventId={e.id} />}
        </aside>
      </div>

      <EventFormModal
        open={editing}
        onClose={() => setEditing(false)}
        clubId={room.clubId}
        event={e}
        onSaved={() => {
          setEditing(false);
          event.reload();
        }}
      />
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Uchrashuvni bekor qilasizmi?"
        description="Javob bergan a'zolarga xabar boradi."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Yo&apos;q
            </Button>
            <Button variant="danger" loading={busy} onClick={() => remove(e)}>
              Bekor qilish
            </Button>
          </>
        }
      />
    </>
  );
}

/** Personal reminder ("Qachon eslatay?"). [pending backend] */
function ReminderCard({ eventId }: { eventId: number }) {
  const room = useClubRoom();
  const toast = useToast();
  const reminder = useQuery(() => api.activities.reminder(room.clubId, eventId), [room.clubId, eventId]);
  const [value, setValue] = useState<string | null>(null);
  const current = value ?? (reminder.data?.minutes_before != null ? String(reminder.data.minutes_before) : "");

  async function change(v: string) {
    setValue(v);
    try {
      await api.activities.setReminder(room.clubId, eventId, v ? Number(v) : null);
      toast.success(v ? "Eslatma saqlandi" : "Eslatma o'chirildi");
    } catch (err) {
      setValue(null);
      toast.error("Saqlanmadi", authErrorMessage(err));
    }
  }

  return (
    <Card padding="md">
      <h2 className="font-semibold text-ink">Eslatma</h2>
      <Select className="mt-3" label="Qachon eslatay?" value={current} onChange={(ev) => change(ev.target.value)} options={REMINDERS} disabled={reminder.loading && !reminder.data} />
    </Card>
  );
}
