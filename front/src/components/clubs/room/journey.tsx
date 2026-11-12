"use client";

import { Bookmark, Check, Flag } from "lucide-react";
import { AvatarStack, Button, Card } from "@/components/ui";
import { api, type GetMilestoneProgress } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { milestoneRange, scheduledIndex } from "@/lib/clubs/milestones";
import { usePeople } from "@/lib/clubs/people";
import { todayISO } from "@/lib/clubs/schedule";
import { formatDate, formatDayLabel } from "@/lib/format";
import { useClubRoom } from "./room-provider";

/** Subtitle under "Klub sayohati". */
function journeyNote(index: number, finished: boolean, scheduled: number, nextDate: string | null): string {
  if (finished) return "Siz kitobni tugatdingiz — barcha muhokamalar ochiq";
  if (index < 0) return "Qayergacha o'qiganingizni belgilang — muhokamalar shunga qarab ochiladi";
  const next = nextDate ? ` — keyingi bekat ${formatDate(nextDate)}` : " — oldinda yakuniy suhbat";
  if (index >= scheduled) return `Siz jadval bo'yicha ketyapsiz${next}`;
  const behind = scheduled - index;
  return `Jadvaldan ${behind} bosqich ortdasiz — shoshilmang, muhokamalar sizni kutadi`;
}

/** Klub sayohati on K-Club: the milestones as stations, who is where, and the reader's marker. */
export function Journey() {
  const room = useClubRoom();
  const read = room.read!;
  const { milestones, session } = read;
  const progress = useQuery(() => api.sessions.membersProgress(room.clubId, session.id), [room.clubId, session.id, room.progress?.milestone_id, room.progress?.is_finished]);
  const rows = progress.data ?? [];
  const name = usePeople(rows.map((r) => r.user_id));

  const me = room.progress;
  const { index, finished } = room.position;
  const today = todayISO();
  const scheduled = scheduledIndex(milestones, today);
  const nextDate = index >= 0 && index + 1 < milestones.length ? milestones[index + 1].target_date : null;

  const at = (pred: (p: GetMilestoneProgress) => boolean) => rows.filter((p) => pred(p) && p.user_id !== me?.user_id);
  // Station n: milestones[0..len-1], then the finale.
  const stations = [
    ...milestones.map((m, i) => ({
      key: String(m.id),
      label: m.label,
      meta: `${milestoneRange(milestones, m)} · ${formatDayLabel(m.target_date)}`,
      others: at((p) => !p.is_finished && p.milestone_id === m.id),
      mine: !finished && index === i,
      done: finished || i < index,
      finale: false,
    })),
    {
      key: "finale",
      label: "Mana tugadi!",
      meta: "Yakuniy suhbat",
      others: at((p) => p.is_finished),
      mine: finished,
      done: false,
      finale: true,
    },
  ];
  const myStation = finished ? stations.length - 1 : index;

  return (
    <Card padding="lg">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-ink sm:text-2xl">Klub sayohati</h2>
          <p className="mt-1 text-[0.9375rem] text-muted">{journeyNote(index, finished, scheduled, nextDate)}</p>
        </div>
        <Button onClick={room.openProgress} leftIcon={<Bookmark className="size-4" />}>
          Qayergacha o&apos;qidim?
        </Button>
      </div>

      <div className="-mx-5 mt-6 overflow-x-auto px-5 pb-1 [scrollbar-width:thin] sm:-mx-8 sm:px-8">
        <ol className="relative grid min-w-[40rem]" style={{ gridTemplateColumns: `repeat(${stations.length}, minmax(0, 1fr))` }}>
          {stations.map((s, i) => {
            const people = s.others.map((p) => name(p.user_id, p.username));
            const lineDone = i < myStation;
            return (
              <li key={s.key} className="relative flex flex-col items-center text-center">
                {/* who is here */}
                <div className="flex h-8 items-center gap-1.5 text-xs text-muted">
                  {s.mine ? (
                    <span className="rounded-full bg-dark px-3 py-1.5 text-xs font-semibold text-on-dark">
                      Siz{people.length > 0 && ` + ${people.length} kishi`}
                    </span>
                  ) : people.length > 0 ? (
                    <>
                      <AvatarStack names={people} max={2} size="xs" />
                      {people.length > 2 && <span aria-label={`yana ${people.length - 2} kishi`}>+{people.length - 2}</span>}
                    </>
                  ) : (
                    <span>hali hech kim</span>
                  )}
                </div>
                {/* track */}
                <div className="relative mt-3 flex h-8 w-full items-center justify-center">
                  {i < stations.length - 1 && (
                    <span
                      aria-hidden
                      className={cn("absolute top-1/2 left-1/2 w-full -translate-y-1/2", lineDone ? "h-0.5 bg-primary" : "border-t-2 border-dashed border-border-strong")}
                    />
                  )}
                  {s.finale ? (
                    <span className={cn("relative inline-flex size-8 items-center justify-center rounded-xl", s.mine ? "bg-violet text-on-dark" : "bg-violet-soft text-violet")}>
                      <Flag className="size-4" aria-hidden />
                    </span>
                  ) : s.done ? (
                    <span className="relative inline-flex size-7 items-center justify-center rounded-full bg-primary text-on-dark">
                      <Check className="size-4" strokeWidth={3} aria-hidden />
                    </span>
                  ) : s.mine ? (
                    <span className="relative inline-flex size-8 items-center justify-center rounded-full border-[5px] border-primary bg-surface shadow-card" />
                  ) : (
                    <span className="relative inline-flex size-7 rounded-full border-2 border-border-strong bg-surface" />
                  )}
                </div>
                <p className={cn("mt-3 text-[0.9375rem] font-semibold", s.mine ? "text-primary" : "text-ink")}>
                  {s.label}
                  {s.mine && <span className="sr-only"> (siz shu yerdasiz)</span>}
                </p>
                <p className="mt-0.5 px-1 text-xs text-muted">{s.meta}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}
