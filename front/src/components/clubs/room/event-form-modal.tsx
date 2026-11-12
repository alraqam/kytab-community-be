"use client";

import { useState } from "react";
import { Button, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { api, type GetClubEvent } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { addDays, todayISO } from "@/lib/clubs/schedule";
import { browserZone, EVENT_ZONES, isoToZoned, zonedToISO } from "@/lib/clubs/time-zone";

interface EventFormModalProps {
  open: boolean;
  onClose(): void;
  clubId: number;
  /** Edit this event; omit to create. */
  event?: GetClubEvent | null;
  onSaved(event: GetClubEvent | null): void;
}

function initial(event?: GetClubEvent | null) {
  if (event) {
    const start = isoToZoned(event.start_at, event.timezone);
    const end = isoToZoned(event.end_at, event.timezone);
    return {
      title: event.title,
      description: event.description ?? "",
      date: start.date,
      start: start.time,
      end: end.time,
      zone: event.timezone,
      location: event.location_text ?? "",
      url: event.meeting_url ?? "",
    };
  }
  const zone = EVENT_ZONES.some((z) => z.value === browserZone()) ? browserZone() : "Asia/Tashkent";
  return { title: "", description: "", date: addDays(todayISO(), 7), start: "20:00", end: "21:30", zone, location: "", url: "" };
}

/** Create or edit an event (our design): title, description, time with zone, place or meeting link. */
export function EventFormModal({ open, onClose, clubId, event, onSaved }: EventFormModalProps) {
  const toast = useToast();
  const [form, setForm] = useState(() => initial(event));
  const [shownFor, setShownFor] = useState<number | null | undefined>(undefined);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);

  // Refill when the dialog opens for another event.
  const key = open ? (event?.id ?? null) : undefined;
  if (key !== shownFor) {
    setShownFor(key);
    if (open) {
      setForm(initial(event));
      setShowErrors(false);
    }
  }

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const startISO = form.date && form.start ? zonedToISO(form.date, form.start, form.zone) : "";
  const endISO = form.date && form.end ? zonedToISO(form.date, form.end, form.zone) : "";
  const urlOk = !form.url.trim() || /^https?:\/\/\S+$/.test(form.url.trim());
  const errors = {
    title: !form.title.trim() ? "Nom yozing" : null,
    time: !startISO || !endISO ? "Sana va vaqtni tanlang" : new Date(endISO) <= new Date(startISO) ? "Tugash vaqti boshlanishdan keyin bo'lsin" : null,
    place: !form.location.trim() && !form.url.trim() ? "Joy yoki uchrashuv havolasini kiriting" : null,
    url: urlOk ? null : "Havola https:// bilan boshlansin",
  };
  const invalid = Object.values(errors).some(Boolean);

  async function submit() {
    setShowErrors(true);
    if (invalid) return;
    setBusy(true);
    const body = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      start_at: startISO,
      end_at: endISO,
      timezone: form.zone,
      location_text: form.location.trim() || null,
      meeting_url: form.url.trim() || null,
    };
    try {
      if (event) {
        await api.activities.updateEvent(clubId, event.id, body);
        toast.success("Uchrashuv yangilandi", "A'zolarga xabar boradi.");
        onSaved({ ...event, ...body });
      } else {
        const created = await api.activities.createEvent(clubId, body);
        toast.success("Uchrashuv belgilandi", "A'zolarga xabar boradi.");
        onSaved(created);
      }
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={event ? "Uchrashuvni tahrirlash" : "Yangi uchrashuv"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button loading={busy} onClick={submit}>
            {event ? "Saqlash" : "Belgilash"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Input label="Nomi" value={form.title} maxLength={100} onChange={(e) => set({ title: e.target.value })} placeholder="Masalan: Birinchi yarim — onlayn suhbat" error={showErrors ? errors.title : undefined} />
        <Textarea
          label="Nimani muhokama qilamiz"
          rows={3}
          maxLength={512}
          showCount
          value={form.description}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="Qaysi bosqichlar, kimlar uchun, nimaga tayyorlanish kerak."
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Sana" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} error={showErrors ? errors.time : undefined} />
          <Input label="Boshlanishi" type="time" value={form.start} onChange={(e) => set({ start: e.target.value })} />
          <Input label="Tugashi" type="time" value={form.end} onChange={(e) => set({ end: e.target.value })} />
        </div>
        <Select
          label="Vaqt mintaqasi"
          value={form.zone}
          onChange={(e) => set({ zone: e.target.value })}
          options={EVENT_ZONES.some((z) => z.value === form.zone) ? EVENT_ZONES : [...EVENT_ZONES, { value: form.zone, label: form.zone }]}
          hint="A'zolar vaqtni o'z mintaqasida ko'radi."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Joy" value={form.location} maxLength={100} onChange={(e) => set({ location: e.target.value })} placeholder="Google Meet yoki manzil" error={showErrors ? errors.place : undefined} />
          <Input label="Uchrashuv havolasi" type="url" value={form.url} maxLength={100} onChange={(e) => set({ url: e.target.value })} placeholder="https://meet.google.com/…" error={showErrors ? errors.url : undefined} />
        </div>
      </div>
    </Modal>
  );
}
