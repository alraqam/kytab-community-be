"use client";

import { BarChart3, Check, CircleHelp, Lock, Plus, Trophy, X } from "lucide-react";
import { useState } from "react";
import { BookCover, Button, Card, EmptyState, Modal, Tag, useToast } from "@/components/ui";
import { api, type GetVotingPoll, type GetWork, type PollNomination } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { usePeople } from "@/lib/clubs/people";
import { formatDate, formatTime } from "@/lib/format";
import { authorsOf, BookPicker } from "./book-picker";
import { PollFormModal } from "./poll-form-modal";
import { RoomPage } from "./room-page";
import { ChangeBookModal } from "./schedule-page";
import { useClubRoom } from "./room-provider";

/** 09 So'rovnoma (K-Poll): voting, member nominations with moderator approval, past polls. */
export function PollPage() {
  return (
    <RoomPage>
      <Polls />
    </RoomPage>
  );
}

function Polls() {
  const room = useClubRoom();
  const polls = useQuery(() => (room.canView ? api.activities.polls(room.clubId) : Promise.resolve([])), [room.clubId, room.canView]);
  const [selected, setSelected] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  if (!room.canView) return null;

  const list = polls.data ?? [];
  const active = list.find((p) => p.status === "active") ?? null;
  const current = list.find((p) => p.id === selected) ?? active ?? list[0] ?? null;
  const past = list.filter((p) => p.id !== current?.id);

  return (
    <>
      {polls.loading && !polls.data ? (
        <div className="h-56 animate-pulse rounded-card bg-violet-soft" />
      ) : current ? (
        <PollView key={current.id} poll={current} onChanged={polls.reload} />
      ) : (
        <EmptyState
          icon={<BarChart3 />}
          title="Hozir so'rovnoma yo'q"
          description={room.isManager ? "Keyingi kitobni a'zolar bilan birga tanlang." : "Moderatorlar so'rovnoma ochganda bu yerda ovoz berasiz."}
          action={room.isManager && <Button onClick={() => setCreating(true)}>Yangi so&apos;rovnoma</Button>}
        />
      )}

      {room.isManager && current && !active && (
        <Button className="mt-6" variant="soft" leftIcon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
          Yangi so&apos;rovnoma
        </Button>
      )}

      {past.length > 0 && (
        <section className="mt-12" aria-labelledby="past-polls">
          <h2 id="past-polls" className="mb-3 text-lg font-semibold text-ink">
            {active && current?.id !== active.id ? "Boshqa so'rovnomalar" : "Oldingi so'rovnomalar"}
          </h2>
          <ul className="flex flex-col gap-2">
            {past.map((p) => (
              <PastPollRow key={p.id} poll={p} onOpen={() => setSelected(p.id)} />
            ))}
          </ul>
        </section>
      )}

      <PollFormModal
        open={creating}
        onClose={() => setCreating(false)}
        clubId={room.clubId}
        onCreated={(p) => {
          setCreating(false);
          setSelected(p.id);
          polls.reload();
        }}
      />
    </>
  );
}

function PastPollRow({ poll, onOpen }: { poll: GetVotingPoll; onOpen(): void }) {
  const room = useClubRoom();
  const details = useQuery(() => api.activities.pollDetails(room.clubId, poll.id), [room.clubId, poll.id]);
  const results = useQuery(() => api.activities.pollResults(room.clubId, poll.id), [room.clubId, poll.id]);
  const winner = [...(results.data ?? [])].sort((a, b) => b.vote_count - a.vote_count)[0];
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 rounded-card bg-surface px-5 py-4 text-left shadow-card hover:shadow-pop">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-soft text-violet">
          <BarChart3 className="size-4.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">{details.data?.title ?? "So'rovnoma"}</span>
          <span className="block truncate text-sm text-muted">
            {poll.status === "active" ? "ochiq" : `${formatDate(poll.closes_at)} yopilgan`}
            {winner && winner.vote_count > 0 && ` · g'olib: ${winner.work_title}`}
          </span>
        </span>
      </button>
    </li>
  );
}

function PollView({ poll, onChanged }: { poll: GetVotingPoll; onChanged(): void }) {
  const room = useClubRoom();
  const toast = useToast();
  const { user } = useSession();
  const clubId = room.clubId;
  // Poll winner → next read: managers confirm it themselves (FR-CLB-17); it is never set automatically.
  const [nextRead, setNextRead] = useState<GetWork | null>(null);
  const details = useQuery(() => api.activities.pollDetails(clubId, poll.id), [clubId, poll.id]);
  const results = useQuery(() => api.activities.pollResults(clubId, poll.id), [clubId, poll.id]);
  const votes = useQuery(() => api.activities.votes(clubId, poll.id), [clubId, poll.id]);
  const nominations = useQuery(() => api.activities.nominations(clubId, poll.id), [clubId, poll.id]);
  const workIds = (results.data ?? []).map((r) => r.work_id).concat((nominations.data ?? []).map((n) => n.work_id));
  const works = useQuery(
    () => Promise.all([...new Set(workIds)].map((id) => api.works.get(id).catch(() => null))),
    [[...new Set(workIds)].sort().join(",")],
  );
  const name = usePeople((nominations.data ?? []).map((n) => n.nominated_by_id));

  const [voting, setVoting] = useState<number | null>(null);
  const [nominating, setNominating] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);

  const isOpen = poll.status === "active";
  const mine = votes.data?.find((v) => v.user_id === user?.id)?.candidate_id ?? null;
  const rows = [...(results.data ?? [])].sort((a, b) => b.vote_count - a.vote_count);
  const max = Math.max(1, ...rows.map((r) => r.vote_count));
  const workOf = (id: number): GetWork | null => works.data?.find((w) => w?.id === id) ?? null;
  const nominationOf = (candidateId: number) => nominations.data?.find((n) => n.candidate_id === candidateId);
  const pending = (nominations.data ?? []).filter((n) => n.status === "pending");
  const visiblePending = room.isManager ? pending : pending.filter((n) => n.nominated_by_id === user?.id);
  const voters = votes.data?.length ?? 0;

  async function vote(candidateId: number) {
    setVoting(candidateId);
    try {
      await api.activities.vote(clubId, poll.id, candidateId);
      results.reload();
      votes.reload();
    } catch (e) {
      toast.error("Ovoz saqlanmadi", authErrorMessage(e));
    } finally {
      setVoting(null);
    }
  }

  async function review(n: PollNomination, approve: boolean) {
    try {
      await api.activities.reviewNomination(clubId, poll.id, n.id, approve);
      toast.success(approve ? "Nomzod qo'shildi" : "Taklif rad etildi", n.work_title ?? undefined);
      nominations.reload();
      results.reload();
    } catch (e) {
      toast.error("Bajarilmadi", authErrorMessage(e));
    }
  }

  async function close() {
    setBusy(true);
    try {
      await api.activities.closePoll(clubId, poll.id);
      toast.success("So'rovnoma yopildi");
      setConfirmClose(false);
      onChanged();
    } catch (e) {
      toast.error("Yopib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* hero */}
      <section className="relative isolate overflow-hidden rounded-card bg-violet-soft px-5 py-7 sm:px-10 sm:py-10">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-24 -z-10 size-80 rounded-full border-[3.5rem] border-violet-muted/30" />
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
          <span className="inline-flex size-16 shrink-0 items-center justify-center rounded-2xl bg-violet text-on-dark sm:size-20">
            <BarChart3 className="size-7 sm:size-8" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-2">
              <Tag size="xs" tone="outline">
                {isOpen ? "So'rovnoma ochiq" : "Yopilgan"}
              </Tag>
              <Tag size="xs" tone="outline">
                {formatDate(poll.closes_at)}, {formatTime(poll.closes_at)} {isOpen ? "gacha" : ""}
              </Tag>
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem] sm:leading-tight">{details.data?.title ?? "Keyingi kitob"}</h1>
            {details.data?.description && <p className="mt-2 max-w-2xl text-[0.9375rem] text-violet">{details.data.description}</p>}
          </div>
          <div className="shrink-0 self-start rounded-2xl bg-surface px-6 py-4 text-center shadow-card lg:self-center">
            <p className="text-3xl font-bold text-violet">{voters}</p>
            <p className="text-xs text-muted">{room.club.member_count} a&apos;zodan ovoz berdi</p>
          </div>
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold text-ink">
          Nomzodlar
          <button type="button" onClick={() => setHelp(true)} aria-label="Qanday ishlaydi?" className="inline-flex size-7 items-center justify-center rounded-full bg-surface-muted text-muted hover:text-ink">
            <CircleHelp className="size-4" />
          </button>
        </h2>
        <div className="flex flex-wrap gap-2">
          {isOpen && room.isMember && (
            <Button variant="soft" size="sm" leftIcon={<Plus className="size-4" />} onClick={() => setNominating(true)}>
              Kitob taklif qilish
            </Button>
          )}
          {isOpen && room.isManager && (
            <Button variant="danger-soft" size="sm" leftIcon={<Lock className="size-4" />} onClick={() => setConfirmClose(true)}>
              Yopish
            </Button>
          )}
        </div>
      </div>

      <ul className="mt-4 flex flex-col gap-3">
        {rows.map((r, i) => {
          const work = workOf(r.work_id);
          const nom = nominationOf(r.candidate_id);
          const isMine = r.candidate_id === mine;
          const winner = !isOpen && i === 0 && r.vote_count > 0;
          return (
            <li key={r.candidate_id}>
              <Card padding="sm" className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 sm:flex-nowrap sm:px-5", (isMine || winner) && "ring-1 ring-violet")}>
                <BookCover title={r.work_title ?? "Kitob"} src={work?.cover_url} size="sm" className="hidden h-16 w-11 xs:block sm:h-auto sm:w-auto" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-ink">{r.work_title}</h3>
                    {isMine && (
                      <Tag size="xs" tone="violet">
                        Sizning ovozingiz
                      </Tag>
                    )}
                    {winner && (
                      <Tag size="xs" tone="violet" icon={<Trophy className="size-3" />}>
                        G&apos;olib
                      </Tag>
                    )}
                    {winner && room.isManager && work && room.read?.session.work_id !== r.work_id && (
                      <Button size="sm" variant="secondary" onClick={() => setNextRead(work)}>
                        Keyingi kitob qilish
                      </Button>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-sm text-muted">
                    {[work ? authorsOf(work) : null, nom && nom.nominated_by_id ? `${name(nom.nominated_by_id, nom.nominated_by_username)} qo'shdi` : null].filter(Boolean).join(" · ")}
                  </p>
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                      <div className={cn("h-full rounded-full transition-[width]", isMine || winner ? "bg-violet" : "bg-violet-muted")} style={{ width: `${(r.vote_count / max) * 100}%` }} />
                    </div>
                    <span className="w-14 shrink-0 text-right text-sm font-semibold text-ink">{r.vote_count} ovoz</span>
                  </div>
                </div>
                {isOpen && room.isMember && (
                  <Button
                    size="sm"
                    loading={voting === r.candidate_id}
                    disabled={isMine || voting !== null}
                    onClick={() => vote(r.candidate_id)}
                    className={cn("shrink-0 max-sm:w-full", isMine ? "bg-violet text-on-dark disabled:opacity-100" : "bg-violet-soft text-violet hover:bg-violet-muted/40")}
                    leftIcon={isMine ? <Check className="size-4" /> : undefined}
                  >
                    {isMine ? "Ovoz berildi" : mine ? "Ovozni o'zgartirish" : "Ovoz berish"}
                  </Button>
                )}
              </Card>
            </li>
          );
        })}
        {results.data && rows.length === 0 && (
          <li className="rounded-card bg-surface-muted px-5 py-6 text-center text-sm text-muted">Hali nomzod yo&apos;q. Birinchi bo&apos;lib kitob taklif qiling.</li>
        )}
      </ul>

      {visiblePending.length > 0 && (
        <section className="mt-8" aria-labelledby="pending-noms">
          <h2 id="pending-noms" className="mb-3 text-lg font-semibold text-ink">
            {room.isManager ? "Tasdiqlash kutilmoqda" : "Sizning taklifingiz"} <span className="text-muted">· {visiblePending.length}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {visiblePending.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-3 rounded-card bg-surface px-4 py-3.5 shadow-card sm:px-5">
                <div className="min-w-[11rem] flex-1">
                  <p className="font-semibold text-ink">{n.work_title}</p>
                  <p className="text-sm text-muted">{name(n.nominated_by_id, n.nominated_by_username)} taklif qildi</p>
                </div>
                {room.isManager ? (
                  <div className="flex gap-2">
                    <Button size="sm" leftIcon={<Check className="size-4" />} onClick={() => review(n, true)}>
                      Qo&apos;shish
                    </Button>
                    <Button size="sm" variant="secondary" leftIcon={<X className="size-4" />} onClick={() => review(n, false)}>
                      Rad etish
                    </Button>
                  </div>
                ) : (
                  <Tag tone="warning" size="xs">
                    ko&apos;rib chiqilmoqda
                  </Tag>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <NominateModal
        open={nominating}
        onClose={() => setNominating(false)}
        poll={poll}
        taken={nominations.data ?? []}
        onDone={() => {
          setNominating(false);
          nominations.reload();
          results.reload();
        }}
      />

      <Modal
        open={help}
        onClose={() => setHelp(false)}
        size="sm"
        title="So'rovnoma qanday ishlaydi?"
        footer={<Button onClick={() => setHelp(false)}>Tushunarli</Button>}
      >
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[0.9375rem] text-text">
          <li>Har bir a&apos;zo bitta ovoz beradi va uni tugashigacha o&apos;zgartira oladi.</li>
          <li>Istalgan a&apos;zo katalogdan kitob taklif qiladi; moderator tasdiqlagach u nomzodga aylanadi.</li>
          <li>So&apos;rovnoma yopilganda eng ko&apos;p ovoz olgan kitob g&apos;olib bo&apos;ladi.</li>
        </ul>
      </Modal>

      <Modal
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        size="sm"
        title="So'rovnomani yopasizmi?"
        description="Ovoz berish to'xtaydi va natijalar e'lon qilinadi."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmClose(false)}>
              Bekor qilish
            </Button>
            <Button variant="danger" loading={busy} onClick={close}>
              Yopish
            </Button>
          </>
        }
      />
      <ChangeBookModal open={!!nextRead} onClose={() => setNextRead(null)} read={room.read} presetWork={nextRead} />
    </>
  );
}

function NominateModal({ open, onClose, poll, taken, onDone }: { open: boolean; onClose(): void; poll: GetVotingPoll; taken: PollNomination[]; onDone(): void }) {
  const room = useClubRoom();
  const toast = useToast();
  const [work, setWork] = useState<GetWork | null>(null);
  const [busy, setBusy] = useState(false);
  const disabled = Object.fromEntries(
    taken.filter((n) => n.status !== "rejected").map((n) => [n.work_id, n.status === "approved" ? "Allaqachon nomzod" : "Taklif qilingan"]),
  );

  async function send() {
    if (!work) return;
    setBusy(true);
    try {
      const n = await api.activities.nominate(room.clubId, poll.id, work.id);
      toast.success(n.status === "approved" ? "Nomzod qo'shildi" : "Taklif yuborildi", n.status === "approved" ? work.canonical_title : "Moderator tasdiqlagach ro'yxatga qo'shiladi.");
      setWork(null);
      onDone();
    } catch (e) {
      toast.error("Yuborilmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kitob taklif qilish"
      description={room.isManager ? "Tanlangan kitob darhol nomzodlarga qo'shiladi." : "Moderator tasdiqlagach kitob nomzodlar ro'yxatiga qo'shiladi."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button loading={busy} disabled={!work} onClick={send}>
            Taklif qilish
          </Button>
        </>
      }
    >
      <BookPicker selected={work ? [work.id] : []} onToggle={(w) => setWork((cur) => (cur?.id === w.id ? null : w))} disabled={disabled} />
    </Modal>
  );
}
