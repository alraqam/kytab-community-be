"use client";

import { Check, Lock, MessagesSquare, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ButtonLink, EmptyState, SearchBar } from "@/components/ui";
import { api, type GetMilestone } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { isMilestoneOpen, milestoneRange, readerPosition } from "@/lib/clubs/milestones";
import { loadThreadSummaries, type ThreadSummary } from "@/lib/clubs/threads";
import { formatDateShort, formatUntil } from "@/lib/format";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";
import { ThreadCard } from "./thread-card";

const GENERAL = "umumiy";
const ALL = "";

/** 07 Muhokamalar (K-Discussions). `?bosqich=<milestone id|umumiy>` preselects a chip; `?sessiya=<id>` opens a past read. */
export function DiscussionsPage() {
  const room = useClubRoom();
  return (
    <RoomPage width="narrow">
      {room.canView && <Discussions />}
    </RoomPage>
  );
}

function Discussions() {
  const room = useClubRoom();
  const params = useSearchParams();
  const archiveId = Number(params.get("sessiya")) || null;
  const [filter, setFilter] = useState(params.get("bosqich") ?? ALL);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");

  const active = room.read;
  const isArchive = archiveId !== null && archiveId !== active?.session.id;

  // A past read: its own milestones and the reader's marker in it.
  const archive = useQuery(async () => {
    if (!isArchive) return null;
    const [sessions, milestones, progress] = await Promise.all([
      api.sessions.list(room.clubId),
      api.sessions.milestones(room.clubId, archiveId!),
      api.sessions.myProgress(room.clubId, archiveId!).catch(() => null),
    ]);
    return { session: sessions.find((s) => s.id === archiveId) ?? null, milestones, position: readerPosition(milestones, progress) };
  }, [room.clubId, archiveId, isArchive]);

  const milestones: GetMilestone[] = isArchive ? (archive.data?.milestones ?? []) : (active?.milestones ?? []);
  const position = isArchive ? (archive.data?.position ?? { index: -1, finished: false }) : room.position;
  const sessionId = isArchive ? archiveId : (active?.session.id ?? null);
  const isOpen = (id: number | null) => isMilestoneOpen(milestones, position, id);

  const list = useQuery(
    () =>
      isArchive && !archive.data
        ? Promise.resolve([] as ThreadSummary[])
        : loadThreadSummaries({ clubId: room.clubId, sessionId, milestones, isOpen, includeGeneral: !isArchive }),
    [room.clubId, sessionId, milestones.map((m) => m.id).join(","), position.index, position.finished, isArchive, !!archive.data],
  );

  const t = term.trim().toLowerCase();
  const all = (list.data ?? []).filter((s) => !t || s.thread.title.toLowerCase().includes(t));
  const pick = (s: ThreadSummary) => filter === ALL || (filter === GENERAL ? s.thread.is_general : String(s.thread.milestone_id) === filter);
  const visible = all.filter(pick);

  // Groups: my stage, earlier stages (newest first), Umumiy, then everything ahead.
  const groups: { key: string; title: ReactNode; note: string; items: ThreadSummary[]; tone?: "primary" | "muted" }[] = [];
  const reversed = milestones.map((m, i) => ({ m, i })).reverse();
  for (const { m, i } of reversed) {
    if (!isOpen(m.id)) continue;
    const mine = !position.finished && i === position.index;
    const items = visible.filter((s) => s.thread.milestone_id === m.id);
    // An empty "my stage" group (with its "Birinchi bo'ling" prompt) only on "Hammasi" or its own chip.
    if (items.length === 0 && !(mine && (filter === ALL || filter === String(m.id)))) continue;
    const note = mine
      ? `${milestoneRange(milestones, m)} · siz shu yerdasiz · ${formatUntil(m.target_date)}`
      : `${milestoneRange(milestones, m)} · ${position.finished || i < position.index ? "yakunlangan" : formatDateShort(m.target_date)}`;
    if (mine) groups.unshift({ key: String(m.id), title: m.label, note, items, tone: "primary" });
    else groups.push({ key: String(m.id), title: m.label, note, items });
  }
  const general = visible.filter((s) => s.thread.is_general);
  if (general.length) groups.push({ key: GENERAL, title: "Umumiy", note: "spoylersiz, istalgan payt", items: general });
  const ahead = visible.filter((s) => !s.open);
  if (ahead.length) groups.push({ key: "ahead", title: "Oldinda", note: "bosqichga yetganingizda ochiladi", items: ahead, tone: "muted" });

  const chips = [
    { value: ALL, label: "Hammasi", icon: null as ReactNode },
    ...(isArchive ? [] : [{ value: GENERAL, label: "Umumiy", icon: null as ReactNode }]),
    ...milestones.map((m, i) => {
      const open = isOpen(m.id);
      const mine = !position.finished && i === position.index;
      return {
        value: String(m.id),
        label: mine ? `${m.label} · siz` : m.label,
        icon: !open ? <Lock className="size-3.5" aria-hidden /> : !mine ? <Check className="size-3.5" aria-hidden /> : null,
      };
    }),
  ];

  const archivedTitle = archive.data?.session?.work_title;
  const newHref = `/davra/${room.clubId}/muhokamalar/yangi${filter && filter !== ALL ? `?bosqich=${filter}` : ""}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">{isArchive ? "Muhokamalar arxivi" : "Muhokamalar"}</h1>
        {!isArchive && room.isMember && (
          <ButtonLink href={newHref} size="lg" leftIcon={<Plus className="size-4" />}>
            Yangi mavzu
          </ButtonLink>
        )}
      </div>
      <p className="mt-2 max-w-2xl text-[0.9375rem] text-muted">
        {isArchive
          ? `${archivedTitle ?? "O'qilgan kitob"} bo'yicha muhokamalar. Yangi javob yozish mumkin, agar mavzu yopilmagan bo'lsa.`
          : "Har bir mavzu bosqichga bog'langan. Siz hali yetmagan bosqichlar sarlavhasi ko'rinadi, matni yopiq turadi."}
      </p>

      <SearchBar
        variant="page"
        className="mt-6 h-12 sm:h-12 sm:pl-5"
        value={query}
        onChange={(v) => {
          setQuery(v);
          if (!v) setTerm("");
        }}
        onSubmit={setTerm}
        placeholder="Mavzu qidirish"
        buttonLabel="Izlash"
      />

      <div role="toolbar" aria-label="Bosqich bo'yicha saralash" className="mt-4 flex max-w-full flex-wrap gap-1 rounded-[1.375rem] bg-surface p-1 shadow-card sm:inline-flex sm:flex-nowrap sm:overflow-x-auto sm:rounded-full sm:p-1.5 [scrollbar-width:none]">
        {chips.map((c) => (
          <button
            key={c.value || "all"}
            type="button"
            aria-pressed={filter === c.value}
            onClick={() => setFilter(c.value)}
            className={cn(
              "inline-flex h-9 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
              filter === c.value ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted",
            )}
          >
            {c.icon}
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-8 flex flex-col gap-8">
        {list.loading && !list.data
          ? Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-card bg-surface shadow-card" />)
          : groups.map((g) => (
              <section key={g.key} aria-label={typeof g.title === "string" ? g.title : undefined}>
                <h2 className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className={cn("text-lg font-semibold", g.tone === "primary" ? "text-primary" : "text-ink")}>{g.title}</span>
                  <span className="text-[0.8125rem] text-muted">{g.note}</span>
                </h2>
                <div className="flex flex-col gap-3">
                  {g.items.map((s) => (
                    <ThreadCard key={s.thread.id} summary={s} clubId={room.clubId} />
                  ))}
                  {g.items.length === 0 && (
                    <p className="rounded-card bg-surface-muted px-5 py-4 text-sm text-muted">
                      Bu bosqichda hali mavzu yo&apos;q.{" "}
                      {!isArchive && (
                        <Link href={`/davra/${room.clubId}/muhokamalar/yangi?bosqich=${g.key}`} className="font-semibold text-primary hover:underline">
                          Birinchi bo&apos;ling
                        </Link>
                      )}
                    </p>
                  )}
                </div>
              </section>
            ))}
        {list.data && groups.length === 0 && (
          <EmptyState
            icon={<MessagesSquare />}
            title={t ? "Hech narsa topilmadi" : "Hali mavzu yo'q"}
            description={t ? "Boshqa so'z bilan qidirib ko'ring." : "Birinchi mavzuni oching — u tanlagan bosqichingizga bog'lanadi."}
            action={!t && !isArchive && room.isMember && <ButtonLink href={newHref}>Yangi mavzu</ButtonLink>}
          />
        )}
      </div>
    </>
  );
}
