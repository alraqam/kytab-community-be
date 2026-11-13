"use client";

import { useState } from "react";
import { BookCover, Button, Input, Modal, ProgressBar, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { ProgressUpdate, ReadingProgress } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { libraryErrorMessage } from "@/lib/library/errors";

interface ProgressModalProps {
  open: boolean;
  onClose(): void;
  workId: number;
  title: string;
  cover?: string | null;
  progress: ReadingProgress | null;
  /** Page count when there is no progress yet (from the edition). */
  totalPages?: number | null;
  onSaved(update: ProgressUpdate): void;
  /**
   * The book is finished. `closed` = the backend already closed the reading
   * (last page logged); false = the reader pressed "Tugatdim".
   */
  onFinish(closed: boolean): void;
}

/** Personal progress: "Qaysi betdasiz?" with today's note. Pages only go forward. */
export function ProgressModal({ open, onClose, title, cover, ...rest }: ProgressModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Qaysi betdasiz?"
      description={title}
      media={<BookCover title={title} src={cover} size="xs" />}
    >
      {open && <ProgressForm {...rest} onClose={onClose} />}
    </Modal>
  );
}

function ProgressForm({ workId, progress, totalPages, onSaved, onFinish, onClose }: Omit<ProgressModalProps, "open" | "title" | "cover">) {
  const toast = useToast();
  const total = progress?.total_pages ?? totalPages ?? null;
  const current = progress?.pages_read ?? 0;
  const [page, setPage] = useState(String(current || ""));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const value = Number(page);
  const error =
    page === ""
      ? undefined
      : !Number.isInteger(value) || value <= 0
        ? "Bet raqamini kiriting."
        : value <= current
          ? `${current}-betdan keyingi betni kiriting.`
          : total && value > total
            ? `Kitobda ${total} bet bor.`
            : undefined;
  const canSave = page !== "" && !error;

  async function save() {
    setBusy(true);
    try {
      const update = await api.library.progress.setPage(workId, value, note.trim() || null);
      onSaved(update);
      onClose();
      if (update.finished) onFinish(true);
      else toast.success(`${value}-bet belgilandi`);
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const last = progress?.logs.at(-1);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) save();
      }}
      className="space-y-5"
    >
      {total && (
        <div>
          <div className="mb-2 flex justify-between text-sm">
            <span className="font-semibold text-ink">{progress?.percent ?? 0}%</span>
            <span className="text-muted">
              {current} / {total} bet
            </span>
          </div>
          <ProgressBar value={current} max={total} label="O'qish jarayoni" />
        </div>
      )}
      <Input
        label="Hozir qaysi betdasiz?"
        type="number"
        inputMode="numeric"
        min={current + 1}
        max={total ?? undefined}
        value={page}
        onChange={(e) => setPage(e.target.value)}
        error={error}
        hint={last ? `Oxirgi qayd: ${formatDate(last.log_date)}` : "Birinchi qaydingiz o'qishni boshlaydi."}
        autoFocus
      />
      <Input label="Izoh (ixtiyoriy)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} placeholder="Bugun qayerda o'qidingiz, nima esda qoldi…" />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        {progress && (
          <Button
            variant="ghost"
            className="sm:mr-auto"
            onClick={() => {
              onClose();
              onFinish(false);
            }}
          >
            Tugatdim
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={busy} disabled={!canSave}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}
