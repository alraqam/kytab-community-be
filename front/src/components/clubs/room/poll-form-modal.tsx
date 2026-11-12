"use client";

import { useState } from "react";
import { Button, Input, Modal, Textarea, useToast } from "@/components/ui";
import { api, type GetVotingPoll, type GetWork } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { addDays, todayISO } from "@/lib/clubs/schedule";
import { useNow } from "@/lib/clubs/use-now";
import { BookPicker } from "./book-picker";

/** "Yangi so'rovnoma" (our design): title, description, closing time and the first candidates. */
export function PollFormModal({ open, onClose, clubId, onCreated }: { open: boolean; onClose(): void; clubId: number; onCreated(poll: GetVotingPoll): void }) {
  const toast = useToast();
  const [title, setTitle] = useState("Keyingi kitobni tanlaymiz");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(() => addDays(todayISO(), 7));
  const [time, setTime] = useState("21:00");
  const [books, setBooks] = useState<GetWork[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);

  const now = useNow();
  const closesAt = `${date}T${time}:00+05:00`;
  const titleError = !title.trim() ? "Sarlavha yozing" : null;
  const dateError = !date || new Date(closesAt).getTime() <= now ? "Tugash vaqti kelajakda bo'lsin" : null;

  function toggle(w: GetWork) {
    setBooks((list) => (list.some((b) => b.id === w.id) ? list.filter((b) => b.id !== w.id) : [...list, w]));
  }

  async function submit() {
    setShowErrors(true);
    if (titleError || dateError) return;
    setBusy(true);
    try {
      const poll = await api.activities.createPoll(clubId, {
        closes_at: closesAt,
        title: title.trim(),
        description: description.trim() || null,
        work_ids: books.map((b) => b.id),
      });
      toast.success("So'rovnoma ochildi", "A'zolarga xabar boradi.");
      onCreated(poll);
    } catch (e) {
      toast.error("Ochib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Yangi so'rovnoma"
      description="A'zolar keyingi kitobga ovoz beradi va o'z nomzodlarini taklif qiladi."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button loading={busy} onClick={submit}>
            So&apos;rovnomani ochish
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Input label="Sarlavha" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} error={showErrors ? titleError : undefined} />
        <Textarea label="Tavsif (ixtiyoriy)" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Masalan: har kim bitta ovoz beradi, ovozni tugashigacha o'zgartirsa bo'ladi." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Tugash sanasi" type="date" value={date} min={todayISO()} onChange={(e) => setDate(e.target.value)} error={showErrors ? dateError : undefined} />
          <Input label="Vaqti (Toshkent)" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-ink">Nomzodlar {books.length > 0 && <span className="text-muted">· {books.length} ta</span>}</p>
          <BookPicker selected={books.map((b) => b.id)} onToggle={toggle} />
          <p className="mt-2 text-xs text-muted">Hozir bo&apos;sh qoldirsangiz ham bo&apos;ladi — a&apos;zolar taklif qiladi, siz tasdiqlaysiz.</p>
        </div>
      </div>
    </Modal>
  );
}
