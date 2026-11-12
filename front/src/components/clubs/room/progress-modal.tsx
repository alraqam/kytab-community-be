"use client";

import { BookOpen, Lock } from "lucide-react";
import { useState } from "react";
import { BookCover, Button, Modal, RadioCards, useToast, type RadioCardOption } from "@/components/ui";
import { api, type GetMilestoneProgress } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { milestoneForPage, milestoneRange, readerPosition, scheduledIndex } from "@/lib/clubs/milestones";
import { todayISO } from "@/lib/clubs/schedule";
import type { ReadInfo } from "./room-provider";

const FINISHED = "finished";

interface ProgressModalProps {
  open: boolean;
  onClose(): void;
  clubId: number;
  read: ReadInfo;
  progress: GetMilestoneProgress | null;
  onSaved(): void;
}

/** 11 Qayergacha o'qidim? (K-Progress): the reader's club marker, with sync from personal progress. */
export function ProgressModal({ open, onClose, clubId, read, progress, onSaved }: ProgressModalProps) {
  const toast = useToast();
  const { session, milestones, work, pages } = read;
  const pos = readerPosition(milestones, progress);
  const current = pos.finished ? FINISHED : pos.index >= 0 ? String(milestones[pos.index].id) : String(milestones[0]?.id ?? "");
  const [value, setValue] = useState(current);
  const [saving, setSaving] = useState(false);

  // Reset the choice each time the dialog opens.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== current) {
    setOpenedFor(current);
    setValue(current);
    setSaving(false);
  }
  if (!open && openedFor !== null) setOpenedFor(null);

  const personal = useQuery(() => (open ? api.sessions.personalPage(session.work_id) : Promise.resolve(null)), [open, session.work_id]);
  const threadCounts = useQuery(
    () =>
      open
        ? Promise.all(milestones.map((m) => api.threads.forMilestone(clubId, session.id, m.id).then((t) => t.length).catch(() => 0)))
        : Promise.resolve([] as number[]),
    [open, clubId, session.id, milestones.map((m) => m.id).join(",")],
  );

  const today = todayISO();
  const scheduled = scheduledIndex(milestones, today);
  const options: RadioCardOption<string>[] = [
    ...milestones.map((m, i) => ({
      value: String(m.id),
      label: m.label,
      meta: milestoneRange(milestones, m),
      badge: i < pos.index || (pos.finished && i <= milestones.length - 1) ? "tugagan" : i === scheduled ? "jadval bo'yicha" : undefined,
    })),
    { value: FINISHED, label: "Tugatdim", meta: "butun kitob" },
  ];

  const selectedIndex = value === FINISHED ? milestones.length : milestones.findIndex((m) => String(m.id) === value);
  const page = personal.data;
  const syncIndex = page != null ? milestoneForPage(milestones, page) : -1;
  const showSync = page != null && syncIndex > pos.index && !pos.finished && String(milestones[syncIndex]?.id) !== value;

  const lockedThreads = (threadCounts.data ?? []).reduce((sum, n, i) => (i > selectedIndex ? sum + n : sum), 0);
  const openUpTo = Math.min(selectedIndex, milestones.length - 1);

  async function save() {
    setSaving(true);
    try {
      await api.sessions.setProgress(clubId, session.id, value === FINISHED ? "finished" : { milestoneId: Number(value) });
      toast.success("Saqlandi", value === FINISHED ? "Tabriklaymiz! Barcha muhokamalar ochildi." : "Muhokamalar yangilandi.");
      onSaved();
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
      setSaving(false);
    }
  }

  const title = work?.canonical_title ?? session.work_title ?? "Kitob";
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      media={<BookCover title={title} size="xs" />}
      title="Qayergacha o'qidingiz?"
      description={[title, pages ? `${pages} bet` : null].filter(Boolean).join(" · ")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button onClick={save} loading={saving} disabled={value === current && !!progress}>
            Saqlash
          </Button>
        </>
      }
    >
      {showSync && (
        <div className="mb-4 flex flex-col gap-3 rounded-panel bg-primary-soft px-4 py-3.5 sm:flex-row sm:items-center">
          <BookOpen className="hidden size-4.5 shrink-0 text-primary sm:block" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-primary">
            <b className="font-semibold">Kytab ilovasida siz {page}-betdasiz.</b> Bu {milestones[syncIndex].label}ga to&apos;g&apos;ri keladi. Shu bilan
            yangilaymizmi?
          </p>
          <Button size="sm" className="self-start sm:self-auto" onClick={() => setValue(String(milestones[syncIndex].id))}>
            Sinxronlash
          </Button>
        </div>
      )}
      <RadioCards label="Bosqichni tanlang" hideLabel layout="rows" options={options} value={value} onChange={setValue} />
      {milestones.length > 0 && (
        <p className="mt-4 flex items-start gap-2.5 rounded-2xl bg-surface-muted px-4 py-3 text-[0.8125rem] text-muted">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {value === FINISHED
              ? "Barcha bosqichlar muhokamalari ochiladi."
              : `${openUpTo === 0 ? "1" : `1–${openUpTo + 1}`}-bosqich muhokamalari ochiladi.`}
            {lockedThreads > 0 && ` Keyingi bosqichlardagi ${lockedThreads} ta mavzu yopiq qoladi.`}
          </span>
        </p>
      )}
    </Modal>
  );
}
