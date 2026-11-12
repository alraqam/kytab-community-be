"use client";

import { Flag } from "lucide-react";
import { Alert, BookCover, Card, Input, Select } from "@/components/ui";
import type { ClubDraft } from "@/lib/clubs/create";
import { buildSchedule, scheduleError, type DraftMilestone } from "@/lib/clubs/schedule";
import { formatDate, formatDateShort, pageRange } from "@/lib/format";

interface StepScheduleProps {
  draft: ClubDraft;
  set(patch: Partial<ClubDraft>): void;
  showErrors: boolean;
}

const STAGE_OPTIONS = [2, 3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: `${n} bosqich` }));
const CADENCE_OPTIONS = [
  { value: "7", label: "Har hafta" },
  { value: "10", label: "Har 10 kunda" },
  { value: "14", label: "Har 2 haftada" },
];

/** Step 3 (our design): split the book into stages with dates. */
export function StepSchedule({ draft, set, showErrors }: StepScheduleProps) {
  const book = draft.book!;
  // The wizard builds the default rows before this step opens.
  const { start, stages, cadenceDays, rows } = draft.schedule;

  function regenerate(patch: Partial<ClubDraft["schedule"]>, pages = book.pages) {
    const next = { ...draft.schedule, ...patch };
    set({ schedule: { ...next, rows: buildSchedule(pages, next.stages, next.start, next.cadenceDays) } });
  }

  function editRow(i: number, patch: Partial<DraftMilestone>) {
    set({ schedule: { ...draft.schedule, rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) } });
  }

  const error = rows.length ? scheduleError(rows, book.pages) : null;
  const last = rows[rows.length - 1];

  return (
    <Card padding="lg">
      <h2 className="text-2xl font-semibold text-ink">O&apos;qish jadvali</h2>
      <p className="mt-1 text-[0.9375rem] text-muted">Kitobni bosqichlarga bo&apos;ling — har bosqich o&apos;z muhokamasiga ega va keyingi bosqich egalari uchun yopiq turadi.</p>

      <div className="mt-6 flex items-center gap-4 rounded-panel bg-surface-muted/70 px-4 py-3">
        <BookCover title={book.title} size="xs" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-semibold text-ink">{book.title}</p>
          <p className="truncate text-sm text-muted">{book.author}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Betlar soni"
          type="number"
          min={0}
          inputMode="numeric"
          value={book.pages}
          onChange={(e) => {
            const pages = Math.max(0, Number(e.target.value) || 0);
            set({ book: { ...book, pages } });
            regenerate({}, pages);
          }}
        />
        <Input label="Boshlanish sanasi" type="date" value={start} onChange={(e) => e.target.value && regenerate({ start: e.target.value })} />
        <Select label="Bosqichlar" value={String(stages)} onChange={(e) => regenerate({ stages: Number(e.target.value) })} options={STAGE_OPTIONS} />
        <Select label="Sur'at" value={String(cadenceDays)} onChange={(e) => regenerate({ cadenceDays: Number(e.target.value) })} options={CADENCE_OPTIONS} />
      </div>

      <ol className="mt-7 flex flex-col gap-2" aria-label="Bosqichlar">
        {rows.map((r, i) => {
          const from = i === 0 ? 1 : rows[i - 1].endPage + 1;
          return (
            <li key={i} className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-2xl border border-border px-4 py-3 sm:grid-cols-[2.25rem_7rem_minmax(0,1fr)_11rem_10rem]">
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">{i + 1}</span>
              <span className="text-[0.9375rem] font-semibold text-ink">{r.label}</span>
              <span className="col-start-2 text-sm text-muted sm:col-start-auto">{pageRange(from, r.endPage)}</span>
              <label className="col-start-2 flex items-center gap-1.5 text-sm whitespace-nowrap text-muted sm:col-start-auto">
                <span className="sr-only">{r.label} oxirgi beti</span>
                <input
                  type="number"
                  min={from}
                  max={book.pages}
                  value={r.endPage}
                  disabled={i === rows.length - 1}
                  onChange={(e) => editRow(i, { endPage: Number(e.target.value) })}
                  className="h-10 w-20 rounded-xl bg-surface-muted px-3 text-[0.9375rem] text-ink focus:bg-surface focus:outline-2 focus:outline-primary disabled:opacity-60"
                />
                <span aria-hidden>-betgacha</span>
              </label>
              <label className="col-start-2 sm:col-start-auto">
                <span className="sr-only">{r.label} sanasi</span>
                <input
                  type="date"
                  value={r.date}
                  min={i === 0 ? start : rows[i - 1].date}
                  onChange={(e) => e.target.value && editRow(i, { date: e.target.value })}
                  className="h-10 w-full rounded-xl bg-surface-muted px-3 text-[0.9375rem] text-ink focus:bg-surface focus:outline-2 focus:outline-primary"
                />
              </label>
            </li>
          );
        })}
        {last && (
          <li className="flex items-center gap-3 rounded-2xl bg-violet-soft px-4 py-3">
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-surface text-violet">
              <Flag className="size-4" />
            </span>
            <span className="text-[0.9375rem] font-semibold text-ink">Mana tugadi!</span>
            <span className="text-sm text-muted">Yakuniy suhbat · {formatDateShort(last.date)}</span>
          </li>
        )}
      </ol>

      {error && (showErrors || rows.length > 0) && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}
      {!error && last && (
        <p className="mt-4 text-sm text-muted">
          Kitob {formatDate(last.date)}da tugaydi. Jadvalni keyin &ldquo;O&apos;qish jadvali&rdquo; sahifasida o&apos;zgartirish mumkin.
        </p>
      )}
    </Card>
  );
}
