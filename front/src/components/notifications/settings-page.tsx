"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Card, ClubAvatar, RadioCards, Segmented, Select, Toggle, useToast } from "@/components/ui";
import {
  api,
  type ChannelSet,
  type ClubNotificationMode,
  type NotificationRowKey,
  type NotificationSettings,
  type Weekday,
} from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { WEEKDAYS } from "@/lib/format";
import { notifyNotificationsChanged } from "@/lib/social/events";

const ROWS: { key: NotificationRowKey; title: string; text: string; managersOnly?: boolean }[] = [
  { key: "invites", title: "Takliflar", text: "Klubga taklif qilinganingizda" },
  { key: "mentions", title: "Eslatib o'tishlar", text: "Kimdir @username yozganda" },
  { key: "replies", title: "Javoblar", text: "Siz ochgan mavzu va fikrlarga" },
  { key: "milestone_opened", title: "Yangi bosqich boshlandi", text: "Siz yetgan bosqich muhokamalari" },
  { key: "milestone_deadline", title: "Bosqich muddati", text: "Muddatdan 3 kun oldin" },
  { key: "events", title: "Uchrashuvlar", text: "Yangi uchrashuv va eslatmalar" },
  { key: "polls", title: "So'rovnomalar", text: "Ochilganda va natija chiqqanda" },
  { key: "join_requests", title: "Qo'shilish so'rovlari", text: "Faqat egasi va moderatorlar uchun", managersOnly: true },
];

const CHANNELS: { key: keyof ChannelSet; label: string }[] = [
  { key: "in_app", label: "Saytda" },
  { key: "email", label: "Email" },
  { key: "push", label: "Push" },
];

const MODES: { value: ClubNotificationMode; label: string }[] = [
  { value: "all", label: "Hammasi" },
  { value: "digest", label: "Jamlanma" },
  { value: "muted", label: "O'chirilgan" },
];

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const HOUR_OPTIONS = HOURS.map((h) => ({ value: h, label: h }));

function CellCheck({ checked, onChange, label, disabled }: { checked: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return (
    <span className="relative inline-flex">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer size-6 cursor-pointer appearance-none rounded-md border-2 border-border-strong bg-surface transition-colors checked:border-primary checked:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute inset-0 m-auto size-3.5 text-white opacity-0 peer-checked:opacity-100" />
    </span>
  );
}

function roleLine(role: string, members: number | null): string {
  if (role === "club_owner") return "Siz egasisiz";
  if (role === "club_moderator") return "Siz moderatorsiz";
  return members != null ? `${members} a'zo` : "A'zo";
}

function Editor({ initial, onSaved }: { initial: NotificationSettings; onSaved(s: NotificationSettings): void }) {
  const toast = useToast();
  const [s, setS] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);
  const manager = s.clubs.some((c) => c.role !== "member");
  const rows = ROWS.filter((r) => !r.managersOnly || manager);
  const anyDigest = s.clubs.some((c) => c.mode === "digest");

  const setChannel = (row: NotificationRowKey, ch: keyof ChannelSet, v: boolean) =>
    setS((p) => ({ ...p, channels: { ...p.channels, [row]: { ...p.channels[row], [ch]: v } } }));

  async function save() {
    setSaving(true);
    try {
      const saved = await api.notifications.saveSettings(s);
      onSaved(saved);
      notifyNotificationsChanged();
      toast.success("Sozlamalar saqlandi");
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card className="divide-y divide-border">
        <Toggle
          className="pb-4"
          label="Hammasini vaqtincha o'chirish"
          description="Takliflar va moderatorlik xabarlari ham to'xtaydi"
          checked={s.muted_all}
          onChange={(v) => setS((p) => ({ ...p, muted_all: v }))}
        />
        <div className="pt-4">
          <Toggle
            label={`Sokin soatlar · ${s.quiet_hours.start}–${s.quiet_hours.end}`}
            description="Bu vaqtda push kelmaydi, ertalab bitta xabarda yig'iladi"
            checked={s.quiet_hours.enabled}
            onChange={(v) => setS((p) => ({ ...p, quiet_hours: { ...p.quiet_hours, enabled: v } }))}
          />
          {s.quiet_hours.enabled && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-sm">
              <Select
                label="Boshlanishi"
                options={HOUR_OPTIONS}
                value={s.quiet_hours.start}
                onChange={(e) => setS((p) => ({ ...p, quiet_hours: { ...p.quiet_hours, start: e.target.value } }))}
              />
              <Select
                label="Tugashi"
                options={HOUR_OPTIONS}
                value={s.quiet_hours.end}
                onChange={(e) => setS((p) => ({ ...p, quiet_hours: { ...p.quiet_hours, end: e.target.value } }))}
              />
            </div>
          )}
        </div>
      </Card>

      <Card className={cn("mt-5 transition-opacity", s.muted_all && "opacity-60")}>
        <h2 className="text-xl font-semibold text-ink">Turlar va kanallar</h2>
        <p className="mt-1 text-[0.9375rem] text-muted">Email va push xabarlarida siz yetmagan bosqich matni hech qachon ko&apos;rsatilmaydi.</p>
        <table className="mt-4 w-full border-separate border-spacing-0">
          <thead>
            <tr className="text-[0.6875rem] font-bold tracking-wider text-muted uppercase">
              <th scope="col" className="px-2 pb-2 text-left sm:px-4">Turi</th>
              {CHANNELS.map((c) => (
                <th key={c.key} scope="col" className="w-12 pb-2 text-center sm:w-20">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={cn(i % 2 === 0 && "bg-surface-muted")}>
                <th scope="row" className="rounded-l-2xl px-2 py-3 text-left font-normal sm:px-4">
                  <span className="block text-[0.9375rem] font-semibold text-ink">{r.title}</span>
                  <span className="block text-xs text-muted">{r.text}</span>
                </th>
                {CHANNELS.map((c, ci) => (
                  <td key={c.key} className={cn("py-3 text-center", ci === CHANNELS.length - 1 && "rounded-r-2xl")}>
                    <CellCheck
                      label={`${r.title}: ${c.label}`}
                      checked={s.channels[r.key][c.key]}
                      onChange={(v) => setChannel(r.key, c.key, v)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {s.clubs.length > 0 && (
        <Card className="mt-5">
          <h2 className="text-xl font-semibold text-ink">Klublar bo&apos;yicha</h2>
          <p className="mt-1 text-[0.9375rem] text-muted">Jamlanma — klubdagi hamma yangiliklar bitta xabarda.</p>
          <ul className="mt-5 flex flex-col gap-4">
            {s.clubs.map((c) => (
              <li key={c.club_id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <ClubAvatar name={c.club_name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-[0.9375rem] font-semibold text-ink">{c.club_name}</p>
                    <p className="text-xs text-muted">{roleLine(c.role, c.member_count)}</p>
                  </div>
                </div>
                <Segmented
                  label={`${c.club_name}: bildirishnomalar`}
                  size="sm"
                  options={MODES}
                  value={c.mode}
                  className="self-start bg-surface-muted shadow-none sm:self-auto"
                  onChange={(mode) => setS((p) => ({ ...p, clubs: p.clubs.map((x) => (x.club_id === c.club_id ? { ...x, mode } : x)) }))}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mt-5">
        <h2 className="mb-4 text-xl font-semibold text-ink">Jamlanma</h2>
        {!anyDigest && (
          <p className="mb-4 text-sm text-muted">Hozir hech bir klub jamlanmada emas — yuqorida klub uchun «Jamlanma»ni tanlang.</p>
        )}
        <RadioCards
          label="Jamlanma chastotasi"
          hideLabel
          className="sm:[&>div]:grid-cols-2"
          value={s.digest.frequency}
          onChange={(frequency) => setS((p) => ({ ...p, digest: { ...p.digest, frequency } }))}
          options={[
            { value: "daily", label: "Kunlik", description: "Har kuni kechqurun" },
            { value: "weekly", label: "Haftalik", description: "Haftada bir marta" },
          ]}
        />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {s.digest.frequency === "weekly" && (
            <Select
              label="Kun"
              options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))}
              value={String(s.digest.day)}
              onChange={(e) => setS((p) => ({ ...p, digest: { ...p.digest, day: Number(e.target.value) as Weekday } }))}
            />
          )}
          <Select
            label="Vaqt"
            options={HOUR_OPTIONS}
            value={s.digest.time}
            onChange={(e) => setS((p) => ({ ...p, digest: { ...p.digest, time: e.target.value } }))}
          />
        </div>
      </Card>

      <div className="sticky bottom-3 z-10 mt-6 flex justify-end gap-3">
        <Button variant="secondary" size="lg" className="h-12 px-6" disabled={!dirty || saving} onClick={() => setS(initial)}>
          Bekor qilish
        </Button>
        <Button size="lg" className="h-12 px-7" loading={saving} disabled={!dirty} onClick={save}>
          Saqlash
        </Button>
      </div>
    </>
  );
}

/** 18 Bildirishnoma sozlamalari (K-NotifSettings), shown inside Sozlamalar. */
export function NotificationSettingsPanel() {
  const settings = useQuery(() => api.notifications.settings(), []);
  const [saved, setSaved] = useState<{ value: NotificationSettings; version: number } | null>(null);
  const initial = saved?.value ?? settings.data;

  return (
    <>
      {settings.error && !settings.data && (
        <Alert tone="error" title="Sozlamalar yuklanmadi" action={<Button size="sm" variant="secondary" onClick={settings.reload}>Qayta urinish</Button>}>
          Birozdan so&apos;ng qayta urinib ko&apos;ring.
        </Alert>
      )}
      {!initial && !settings.error && <div className="h-96 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />}
      {initial && (
        <Editor
          key={saved?.version ?? 0}
          initial={initial}
          onSaved={(value) => setSaved((p) => ({ value, version: (p?.version ?? 0) + 1 }))}
        />
      )}
    </>
  );
}
