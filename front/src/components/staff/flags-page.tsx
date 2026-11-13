"use client";

import { Pencil, Plus, ToggleRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Card, ConfirmModal, EmptyState, Input, Modal, Textarea, Toggle, useToast } from "@/components/ui";
import { api, type GetFeatureFlag } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { formatDateShort } from "@/lib/format";
import { staffErrorMessage } from "@/lib/staff/labels";
import { FilterRow, FilterSearch, ListSkeleton, LoadError, RowMenu, StaffHeading } from "./staff-ui";
import { RequireRole } from "./staff-shell";

/** Feature flags (admin only): on/off, rollout percentage, create / edit / delete (our design). */
export function FlagsPage() {
  return (
    <RequireRole need="admin">
      <Flags />
    </RequireRole>
  );
}

function Flags() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const flags = useQuery(() => api.staff.flags.list(), []);
  const [editing, setEditing] = useState<GetFeatureFlag | "new" | null>(null);
  const [removing, setRemoving] = useState<GetFeatureFlag | null>(null);
  const needle = q.trim().toLowerCase();
  const list = (flags.data ?? []).filter((f) => !needle || f.key.includes(needle) || f.name.toLowerCase().includes(needle));

  async function toggle(f: GetFeatureFlag, on: boolean) {
    try {
      await api.staff.flags.setEnabled(f.id, on);
      toast.success(on ? `«${f.name}» yoqildi` : `«${f.name}» o'chirildi`);
      flags.reload();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
    }
  }

  return (
    <>
      <StaffHeading
        title="Funksiya bayroqlari"
        description="Yangi imkoniyatlarni bosqichma-bosqich yoqing. Foiz — yoqilgan bayroqni ko'radigan kitobxonlar ulushi."
        action={
          <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
            Yangi bayroq
          </Button>
        }
      />
      <FilterRow>
        <FilterSearch value={q} onChange={setQ} label="Bayroqni qidirish" placeholder="Kalit yoki nom" />
      </FilterRow>

      <div className="mt-5">
        {flags.error && !flags.data ? (
          <LoadError error={flags.error} onRetry={flags.reload} />
        ) : !flags.data ? (
          <ListSkeleton rows={3} height="h-24" />
        ) : list.length === 0 ? (
          <EmptyState icon={<ToggleRight />} title="Bayroq yo'q" description="Kod ichida tekshiriladigan kalit bilan bayroq yarating." />
        ) : (
          <ul className="flex flex-col gap-3">
            {list.map((f) => (
              <li key={f.id}>
                <Card padding="md" className="flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{f.name}</p>
                    <code className="mt-0.5 inline-block rounded-md bg-surface-muted px-1.5 py-0.5 text-[0.8125rem] text-muted">{f.key}</code>
                    {f.description && <p className="mt-2 text-[0.9375rem] text-text">{f.description}</p>}
                    <div className="mt-3 flex items-center gap-3">
                      <span className="h-2 w-32 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${f.rollout_percentage}%`, opacity: f.is_enabled ? 1 : 0.35 }} />
                      </span>
                      <span className="text-[0.8125rem] text-muted">
                        {f.rollout_percentage}% kitobxonlar · @{f.created_by_username ?? f.created_by_id} · {formatDateShort(f.created_at)}
                      </span>
                    </div>
                  </div>
                  <Toggle checked={f.is_enabled} onChange={(on) => toggle(f, on)} label={`${f.name}: ${f.is_enabled ? "yoqilgan" : "o'chirilgan"}`} hideLabel />
                  <RowMenu
                    label={`${f.name}: amallar`}
                    items={[
                      { label: "Tahrirlash", icon: <Pencil className="size-4" />, onSelect: () => setEditing(f) },
                      { type: "separator" as const },
                      { label: "O'chirish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setRemoving(f) },
                    ]}
                  />
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing !== null && (
        <FlagForm
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            flags.reload();
          }}
        />
      )}
      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`«${removing?.name ?? ""}» o'chirilsinmi?`}
        description="Kod bu kalitni tekshirsa, funksiya hamma uchun o'chiq hisoblanadi."
        confirmLabel="O'chirish"
        danger
        onConfirm={async () => {
          try {
            await api.staff.flags.remove(removing!.id);
            toast.success("Bayroq o'chirildi");
            flags.reload();
          } catch (e) {
            toast.error("Bajarilmadi", staffErrorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

function FlagForm({ initial, onClose, onSaved }: { initial: GetFeatureFlag | null; onClose(): void; onSaved(): void }) {
  const toast = useToast();
  const [key, setKey] = useState(initial?.key ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [rollout, setRollout] = useState(initial?.rollout_percentage ?? 100);
  const [busy, setBusy] = useState(false);
  const keyValid = /^[a-z][a-z0-9_]*$/.test(key);
  const valid = name.trim() !== "" && (initial !== null || keyValid);

  async function save() {
    setBusy(true);
    try {
      const body = { name: name.trim(), description: description.trim() || null, rollout_percentage: rollout };
      if (initial) await api.staff.flags.update(initial.id, body);
      else await api.staff.flags.create({ key, ...body });
      toast.success(initial ? "Saqlandi" : "Bayroq yaratildi", initial ? undefined : "Yangi bayroq o'chiq holda yaratiladi.");
      onSaved();
    } catch (e) {
      toast.error("Saqlanmadi", staffErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? "Bayroqni tahrirlash" : "Yangi bayroq"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={!valid} loading={busy} onClick={save}>
            Saqlash
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label="Kalit"
          value={key}
          onChange={(e) => setKey(e.target.value.toLowerCase())}
          disabled={initial !== null}
          maxLength={100}
          placeholder="reading_streaks"
          hint={initial ? "Kalitni o'zgartirib bo'lmaydi." : "Kichik lotin harflari, raqamlar va pastki chiziq."}
          error={key && !initial && !keyValid ? "Kalit harf bilan boshlanib, faqat a–z, 0–9 va _ dan iborat bo'lsin." : undefined}
        />
        <Input label="Nomi" value={name} onChange={(e) => setName(e.target.value)} maxLength={255} />
        <Textarea label="Tavsif" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        <div>
          <label htmlFor="flag-rollout" className="flex items-center justify-between text-sm font-semibold text-ink">
            Kitobxonlar ulushi <span className="tabular-nums">{rollout}%</span>
          </label>
          <input id="flag-rollout" type="range" min={0} max={100} step={5} value={rollout} onChange={(e) => setRollout(Number(e.target.value))} className="mt-2 w-full accent-[var(--c-primary)]" />
        </div>
      </div>
    </Modal>
  );
}
