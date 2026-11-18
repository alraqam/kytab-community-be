"use client";

import { Bell, BookPlus, CalendarDays, Flag, MessageSquare, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert, BookCover, Button, Card, EmptyState, Input, Modal, Select, Tag, useToast } from "@/components/ui";
import { api, type GetDiscussionPrompt, type GetWork } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { addDays, buildSchedule, scheduleError, todayISO } from "@/lib/clubs/schedule";
import { formatDateShort, formatWeekdayTime } from "@/lib/format";
import { authorsOf, BookPicker } from "./book-picker";
import { ManageShell } from "./manage-shell";
import { useClubRoom, type ReadInfo } from "./room-provider";

interface Row {
  /** Existing milestone id; undefined for new rows. */
  id?: number;
  label: string;
  endPage: number;
  date: string;
  prompt: string;
  promptId?: number;
}

/** 14 O'qish jadvali (K-Schedule): milestones, prompts, schedule assistant, change book. */
export function SchedulePage() {
  return (
    <ManageShell>
      <ScheduleBody />
    </ManageShell>
  );
}

function ScheduleBody() {
  const room = useClubRoom();
  const [picking, setPicking] = useState(false);
  const read = room.read;

  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">O&apos;qish jadvali</h1>
      <p className="mt-2 text-[0.9375rem] text-muted">Bosqichlar a&apos;zolarning muhokamalarni qachon ko&apos;rishini belgilaydi. O&apos;zgarishlar saqlanganda hamma xabardor bo&apos;ladi.</p>

      {read ? (
        <ScheduleEditor key={read.session.id} read={read} onChangeBook={() => setPicking(true)} />
      ) : (
        <EmptyState
          className="mt-8"
          icon={<BookPlus />}
          title="Hozir kitob tanlanmagan"
          description="Katalogdan kitob tanlang, so'ng uni bosqichlarga bo'ling."
          action={<Button onClick={() => setPicking(true)}>Kitob tanlash</Button>}
        />
      )}

      <ChangeBookModal open={picking} onClose={() => setPicking(false)} read={read} />
    </>
  );
}

async function loadPrompts(clubId: number, read: ReadInfo) {
  const lists = await Promise.all(read.milestones.map((m) => api.sessions.prompts(clubId, read.session.id, m.id).catch(() => [] as GetDiscussionPrompt[])));
  return Object.fromEntries(read.milestones.map((m, i) => [m.id, lists[i][0] ?? null])) as Record<number, GetDiscussionPrompt | null>;
}

function ScheduleEditor({ read, onChangeBook }: { read: ReadInfo; onChangeBook(): void }) {
  const room = useClubRoom();
  const toast = useToast();
  const { session, milestones, work } = read;
  const totalPages = read.pages || milestones[milestones.length - 1]?.boundary_value || 0;
  const prompts = useQuery(() => loadPrompts(room.clubId, read), [room.clubId, session.id, milestones.map((m) => m.id).join(",")]);
  const events = useQuery(() => api.activities.futureEvents(room.clubId).catch(() => []), [room.clubId]);

  const fromServer = (): Row[] =>
    milestones.map((m) => ({
      id: m.id,
      label: m.label,
      endPage: m.boundary_value,
      date: m.target_date,
      prompt: prompts.data?.[m.id]?.text ?? "",
      promptId: prompts.data?.[m.id]?.id,
    }));

  const [rows, setRows] = useState<Row[] | null>(null);
  const current = rows ?? fromServer();
  const dirty = rows !== null;
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  // Assistant
  const today = todayISO();
  const [start, setStart] = useState(session.created_at.slice(0, 10));
  const [end, setEnd] = useState(session.deadline.slice(0, 10));
  const [stages, setStages] = useState(String(Math.max(1, milestones.length || 4)));

  const error = scheduleError(
    current.map((r) => ({ label: r.label || "Bosqich", endPage: r.endPage, date: r.date })),
    totalPages,
  );

  function edit(i: number, patch: Partial<Row>) {
    setRows(current.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function recalc() {
    const n = Math.max(1, Number(stages) || 1);
    const days = Math.max(n, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000));
    const cadence = Math.max(1, Math.floor(days / n));
    const built = buildSchedule(totalPages, n, start, cadence);
    built[built.length - 1].date = end;
    setRows(
      built.map((b, i) => ({
        id: current[i]?.id,
        promptId: current[i]?.promptId,
        prompt: current[i]?.prompt ?? "",
        label: current[i]?.label && !/^\d+-bosqich$/.test(current[i].label) ? current[i].label : b.label,
        endPage: b.endPage,
        date: b.date,
      })),
    );
  }

  function addRow() {
    const last = current[current.length - 1];
    setRows([...current, { label: `${current.length + 1}-bosqich`, endPage: totalPages, date: last ? addDays(last.date, 7) : addDays(today, 7), prompt: "" }]);
  }

  async function save() {
    setShowErrors(true);
    if (error) return;
    setSaving(true);
    const clubId = room.clubId;
    const sid = session.id;
    const problems: string[] = [];
    try {
      const keep = new Set(current.map((r) => r.id).filter(Boolean));
      for (const m of milestones) {
        if (!keep.has(m.id)) {
          try {
            await api.sessions.deleteMilestone(clubId, sid, m.id);
          } catch {
            problems.push(`${m.label} o'chirilmadi: unda a'zolarning belgisi bor`);
          }
        }
      }
      for (const [i, r] of current.entries()) {
        const body = { label: r.label.trim() || `${i + 1}-bosqich`, boundary_type: "page" as const, boundary_value: r.endPage, target_date: r.date, order_index: i };
        let id = r.id;
        if (id) {
          const m = milestones.find((x) => x.id === id)!;
          if (m.label !== body.label || m.boundary_value !== body.boundary_value || m.target_date !== body.target_date || m.order_index !== i) {
            await api.sessions.updateMilestone(clubId, sid, id, body);
          }
        } else {
          id = (await api.sessions.createMilestone(clubId, sid, body)).id;
        }
        const text = r.prompt.trim();
        if (r.promptId && !text) await api.sessions.deletePrompt(clubId, sid, id, r.promptId);
        else if (r.promptId && text !== (prompts.data?.[id]?.text ?? "")) await api.sessions.updatePrompt(clubId, sid, id, r.promptId, text);
        else if (!r.promptId && text) await api.sessions.createPrompt(clubId, sid, id, text);
      }
      if (problems.length) toast.error("Ba'zi o'zgarishlar saqlanmadi", problems.join(". "));
      else toast.success("Jadval saqlandi", `${room.club.member_count} a'zoga xabar boradi.`);
      setRows(null);
      setShowErrors(false);
      prompts.reload();
      room.reload();
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const lastDate = current[current.length - 1]?.date ?? session.deadline.slice(0, 10);
  const finale = (events.data ?? []).find((e) => e.start_at.slice(0, 10) >= lastDate);
  const status = (i: number) => {
    const prev = i === 0 ? null : current[i - 1].date;
    if (current[i].date < today) return { label: "Tugagan", tone: "success" as const };
    if (!prev || prev < today) return { label: "Hozirgi", tone: "primary" as const };
    return { label: "Oldinda", tone: "neutral" as const };
  };

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex flex-col gap-4">
        <Card padding="md" className="flex flex-wrap items-center gap-4">
          <BookCover title={work?.canonical_title ?? session.work_title ?? "Kitob"} src={work?.cover_url} size="sm" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="text-[0.6875rem] font-bold tracking-wider text-primary uppercase">Hozirgi kitob</p>
            <p className="truncate text-lg font-semibold text-ink">{work?.canonical_title ?? session.work_title}</p>
            <p className="truncate text-sm text-muted">
              {[work ? authorsOf(work) : null, `${totalPages} bet`, `${formatDateShort(session.created_at)} – ${formatDateShort(session.deadline)}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Button variant="secondary" onClick={onChangeBook}>
            Kitobni almashtirish
          </Button>
        </Card>

        {current.map((r, i) => {
          const from = i === 0 ? 1 : current[i - 1].endPage + 1;
          const st = status(i);
          return (
            <Card key={r.id ?? `new-${i}`} padding="sm" className="sm:px-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">{i + 1}</span>
                <input
                  aria-label={`${i + 1}-bosqich nomi`}
                  value={r.label}
                  maxLength={60}
                  onChange={(e) => edit(i, { label: e.target.value })}
                  className="h-10 min-w-0 flex-1 basis-40 rounded-field bg-surface-muted px-3 text-[0.9375rem] font-semibold text-ink focus:bg-surface focus:outline-2 focus:outline-primary"
                />
                <span className="inline-flex h-10 items-center gap-1.5 rounded-field bg-surface-muted px-3 text-sm text-muted">
                  bet <span className="w-10 text-center font-semibold text-ink">{from}</span> –
                  <input
                    type="number"
                    aria-label={`${i + 1}-bosqich oxirgi beti`}
                    min={from}
                    max={totalPages}
                    value={r.endPage}
                    onChange={(e) => edit(i, { endPage: Number(e.target.value) })}
                    className="h-8 w-16 rounded-lg bg-surface text-center font-semibold text-ink focus:outline-2 focus:outline-primary"
                  />
                </span>
                <label className="inline-flex h-10 items-center gap-1.5 rounded-field bg-surface-muted px-3 text-sm">
                  <CalendarDays className="size-4 text-muted" aria-hidden />
                  <span className="sr-only">{i + 1}-bosqich sanasi</span>
                  <input type="date" value={r.date} onChange={(e) => edit(i, { date: e.target.value })} className="bg-transparent font-semibold text-ink focus:outline-none" />
                </label>
                <Tag size="xs" tone={st.tone}>
                  {st.label}
                </Tag>
                <button
                  type="button"
                  aria-label={`${i + 1}-bosqichni o'chirish`}
                  onClick={() => setRows(current.filter((_, j) => j !== i))}
                  disabled={current.length <= 1}
                  className="ml-auto inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <label className="mt-3 flex items-center gap-3 pl-11">
                <MessageSquare className="size-4 shrink-0 text-primary" aria-hidden />
                <span className="sr-only">{i + 1}-bosqich muhokama savoli</span>
                <input
                  value={r.prompt}
                  maxLength={200}
                  onChange={(e) => edit(i, { prompt: e.target.value })}
                  placeholder="Muhokama savoli (ixtiyoriy) — bosqich ochilganda a'zolarga ko'rinadi"
                  className="h-10 min-w-0 flex-1 rounded-field bg-surface-muted px-3 text-sm text-ink placeholder:text-subtle focus:bg-surface focus:outline-2 focus:outline-primary"
                />
              </label>
            </Card>
          );
        })}

        <div className="flex flex-wrap items-center gap-3 rounded-card bg-violet-soft px-5 py-4">
          <span className="inline-flex size-8 items-center justify-center rounded-full bg-surface text-violet">
            <Flag className="size-4" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 basis-48 text-[0.9375rem]">
            <span className="mr-3 font-semibold text-violet">Yakuniy suhbat</span>
            <span className="text-sm text-muted">{finale ? `${formatWeekdayTime(finale.start_at)}${finale.location_text ? ` · ${finale.location_text}` : ""}` : "hali belgilanmagan"}</span>
          </p>
          <Link
            href={finale ? `/davra/${room.clubId}/uchrashuvlar/${finale.id}` : `/davra/${room.clubId}/uchrashuvlar?yangi=1`}
            className="text-sm font-semibold text-violet hover:underline"
          >
            {finale ? "Uchrashuvni ko'rish" : "Uchrashuv belgilash"}
          </Link>
        </div>

        <button
          type="button"
          onClick={addRow}
          className="flex h-12 items-center justify-center gap-2 rounded-card border-2 border-dashed border-border-strong text-[0.9375rem] font-semibold text-primary hover:bg-surface"
        >
          <Plus className="size-4" aria-hidden />
          Bosqich qo&apos;shish
        </button>
      </div>

      <aside className="flex flex-col gap-4">
        <Card padding="md">
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <span className="inline-flex size-8 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <CalendarDays className="size-4" aria-hidden />
            </span>
            Jadval yordamchisi
          </h2>
          <p className="mt-2 text-sm text-muted">Sanalar va bosqichlar sonini bering — sahifalar teng bo&apos;linadi. Qo&apos;lda kiritilgan savollar saqlanib qoladi.</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Input label="Boshlanish" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <Input label="Tugash" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            <Select
              label="Bosqichlar"
              value={stages}
              onChange={(e) => setStages(e.target.value)}
              options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
            />
            <Select label="Bo'lish" value="page" onChange={() => undefined} options={[{ value: "page", label: "Sahifalar" }]} />
          </div>
          <Button className="mt-4" block variant="soft" onClick={recalc} disabled={!start || !end || end < start}>
            Qayta hisoblash
          </Button>
        </Card>

        <Card tone="muted" padding="md" className="bg-primary-soft">
          <p className="flex gap-2 text-sm text-primary">
            <Bell className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <b className="font-semibold">Saqlanganda {room.club.member_count} a&apos;zoga xabar boradi.</b> Muddat o&apos;zgarsa, ortda qolganlar alohida eslatma oladi.
            </span>
          </p>
          {showErrors && error && (
            <Alert tone="error" className="mt-3">
              {error}
            </Alert>
          )}
          <Button className="mt-4" block size="lg" loading={saving} disabled={!dirty} onClick={save}>
            Saqlash va xabar berish
          </Button>
          <Button className="mt-2" block variant="white" disabled={!dirty || saving} onClick={() => {
              setRows(null);
              setShowErrors(false);
            }}>
            Bekor qilish
          </Button>
        </Card>
      </aside>
    </div>
  );
}

/**
 * "Kitobni almashtirish": completes the current read and starts a new one.
 * With `presetWork` (a poll winner) the book is already chosen; only the deadline is asked.
 */
export function ChangeBookModal({ open, onClose, read, presetWork = null }: { open: boolean; onClose(): void; read: ReadInfo | null; presetWork?: GetWork | null }) {
  const room = useClubRoom();
  const toast = useToast();
  const [picked, setWork] = useState<GetWork | null>(null);
  const work = presetWork ?? picked;
  const [deadline, setDeadline] = useState(() => addDays(todayISO(), 28));
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!work) return;
    setBusy(true);
    try {
      if (read) await api.sessions.complete(room.clubId, read.session.id);
      await api.sessions.create(room.clubId, { work_id: work.id, deadline: `${deadline}T20:00:00+05:00` });
      toast.success("Yangi kitob tanlandi", "Endi uni bosqichlarga bo'ling — Jadval yordamchisi yordam beradi.");
      setWork(null);
      onClose();
      room.reload();
    } catch (e) {
      toast.error("Almashtirib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={presetWork ? "Keyingi kitob qilib belgilash" : read ? "Kitobni almashtirish" : "Kitob tanlash"}
      description={
        read
          ? `«${read.session.work_title}» tugallangan deb belgilanadi va O'qilgan kitoblarga o'tadi. Muhokamalar arxivda qoladi.`
          : presetWork
            ? `«${presetWork.canonical_title}» klubning keyingi kitobi bo'ladi. Keyin bosqichlarga bo'lasiz.`
            : "Klub nima o'qiydi? Keyin bosqichlarga bo'lasiz."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button loading={busy} disabled={!work} onClick={submit}>
            {read ? "Almashtirish" : "Tanlash"}
          </Button>
        </>
      }
    >
      {!presetWork && (
        <BookPicker selected={work ? [work.id] : []} onToggle={(w) => setWork((c) => (c?.id === w.id ? null : w))} disabled={read ? { [read.session.work_id]: "Hozir o'qilmoqda" } : {}} />
      )}
      <Input className={cn("mt-5")} label="Tugash sanasi" type="date" value={deadline} min={todayISO()} onChange={(e) => setDeadline(e.target.value)} />
    </Modal>
  );
}
