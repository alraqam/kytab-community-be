"use client";

import { PartyPopper } from "lucide-react";
import { useState } from "react";
import { BookCover, Button, Checkbox, Modal, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { GetReview } from "@/lib/api/types";
import { libraryErrorMessage } from "@/lib/library/errors";
import { StarInput } from "./stars";

const MAX_TEXT = 5000;

interface ReviewModalProps {
  open: boolean;
  onClose(): void;
  workId: number;
  title: string;
  author?: string | null;
  cover?: string | null;
  /** Editing an existing review. */
  existing?: GetReview | null;
  /** "finished": shown right after finishing the book ("rate and review" prompt). */
  mode?: "write" | "finished";
  onSaved(): void;
}

/** Write or edit a review: half-star rating, text with **qalin** / ||spoyler||, spoiler flag. */
export function ReviewModal({ open, onClose, ...rest }: ReviewModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={rest.mode === "finished" ? "Tabriklaymiz, kitobni tugatdingiz!" : rest.existing ? "Fikrni tahrirlash" : "Fikr yozish"}
      description={rest.mode === "finished" ? "Baho qo'ying va taassurotlaringizni yozib qoldiring. Buni keyinroq ham qilishingiz mumkin." : rest.title}
      media={
        rest.mode === "finished" ? (
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
            <PartyPopper className="size-6" aria-hidden />
          </span>
        ) : (
          <BookCover title={rest.title} src={rest.cover} size="xs" />
        )
      }
    >
      {/* Remount on open so the form starts from the saved review. */}
      {open && <ReviewForm {...rest} onClose={onClose} />}
    </Modal>
  );
}

function ReviewForm({ workId, existing, mode, onSaved, onClose }: Omit<ReviewModalProps, "open">) {
  const toast = useToast();
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [text, setText] = useState(existing?.text ?? "");
  const [spoiler, setSpoiler] = useState(existing?.contains_spoiler ?? false);
  const [busy, setBusy] = useState(false);
  const canSave = (rating != null || text.trim().length > 0) && text.length <= MAX_TEXT;

  async function save() {
    setBusy(true);
    const body = { rating, text: text.trim() || null, contains_spoiler: spoiler };
    try {
      if (existing) await api.library.reviews.update(workId, existing.id, body);
      else await api.library.reviews.create(workId, body);
      toast.success(existing ? "Fikringiz yangilandi" : "Fikringiz qo'shildi");
      onSaved();
      onClose();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) save();
      }}
      className="space-y-5"
    >
      <div>
        <p className="mb-2 text-sm font-semibold text-ink">Bahoyingiz</p>
        <StarInput value={rating} onChange={setRating} />
        <p className="mt-1.5 text-xs text-muted">Yulduzning chap yarmini bossangiz — yarim yulduz.</p>
      </div>
      <Textarea
        label="Fikringiz"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        maxLength={MAX_TEXT}
        showCount
        placeholder="Kitob sizga nimasi bilan yoqdi yoki yoqmadi?"
        hint="**qalin**, _kursiv_; syujetni ochadigan joyni ||shunday|| yozing."
      />
      <Checkbox
        checked={spoiler}
        onChange={setSpoiler}
        label="Fikrimda spoyler bor"
        description="Fikringiz boshqalarga yopiq ko'rinadi, ular xohlasa ochib o'qiydi."
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          {mode === "finished" ? "Keyinroq" : "Bekor qilish"}
        </Button>
        <Button type="submit" loading={busy} disabled={!canSave}>
          {existing ? "Saqlash" : "Fikrni joylash"}
        </Button>
      </div>
    </form>
  );
}
