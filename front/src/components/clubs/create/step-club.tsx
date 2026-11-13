"use client";

import { Upload, X } from "lucide-react";
import { useRef } from "react";
import { Button, Card, Chip, ClubAvatar, Input, RadioCards, Select, Textarea } from "@/components/ui";
import type { ClubType, GetGenre } from "@/lib/api";
import { DESCRIPTION_MAX, NAME_MAX, type ClubDraft } from "@/lib/clubs/create";
import { LANGUAGES } from "@/lib/clubs/labels";
import { cn } from "@/lib/cn";

export const COVER_TONES = [1, 2, 3, 4, 6];

interface StepClubProps {
  draft: ClubDraft;
  set(patch: Partial<ClubDraft>): void;
  genres: GetGenre[];
  cover: { file: File; url: string } | null;
  onCover(file: File | null): void;
  showErrors: boolean;
}

export function clubStepErrors(d: ClubDraft) {
  return {
    name: !d.name.trim() ? "Klub nomini kiriting" : d.name.length > NAME_MAX ? `Ko'pi bilan ${NAME_MAX} belgi` : null,
    description: d.description.length > DESCRIPTION_MAX ? `Ko'pi bilan ${DESCRIPTION_MAX} belgi` : null,
  };
}

/** Step 1 (K-Create): name, description, mark, language, genres, who can join. */
export function StepClub({ draft, set, genres, cover, onCover, showErrors }: StepClubProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const errors = clubStepErrors(draft);

  return (
    <Card padding="lg">
      <h2 className="text-2xl font-semibold text-ink">Klub haqida</h2>
      <p className="mt-1 text-[0.9375rem] text-muted">Nomi va tavsifi klublar ro&apos;yxatida ko&apos;rinadi. Keyinroq sozlamalardan o&apos;zgartirish mumkin.</p>

      <div className="mt-7 grid gap-8 md:grid-cols-[10rem_minmax(0,1fr)]">
        <div className="flex flex-col items-start gap-3">
          <span className="text-sm font-semibold text-ink">Klub muqovasi</span>
          <ClubAvatar name={draft.name.trim() || "Klub"} src={cover?.url} tone={draft.tone} size="xl" />
          {!cover && (
            <div className="flex gap-2" role="radiogroup" aria-label="Muqova rangi">
              {COVER_TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={draft.tone === t}
                  aria-label={`${t}-rang`}
                  onClick={() => set({ tone: t })}
                  style={{ backgroundImage: `linear-gradient(145deg, var(--c-grad-${t}-from), var(--c-grad-${t}-to))` }}
                  className={cn("size-6 rounded-full ring-offset-2 ring-offset-surface transition", draft.tone === t ? "ring-2 ring-primary" : "hover:scale-110")}
                />
              ))}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-label="Klub rasmi"
            onChange={(e) => {
              onCover(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          {cover ? (
            <Button variant="secondary" size="sm" leftIcon={<X className="size-4" />} onClick={() => onCover(null)}>
              Rasmni olib tashlash
            </Button>
          ) : (
            <Button variant="secondary" size="sm" leftIcon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>
              Rasm yuklash
            </Button>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Input
            label="Klub nomi"
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            maxLength={NAME_MAX}
            showCount
            placeholder="Masalan, Qodiriy davrasi"
            error={showErrors ? (errors.name ?? undefined) : undefined}
          />
          <Textarea
            label="Tavsif"
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
            maxLength={DESCRIPTION_MAX}
            placeholder="Nima o'qiysiz, qanday sur'atda, kimlar uchun?"
            rows={4}
            error={showErrors ? (errors.description ?? undefined) : undefined}
          />
          <div className="grid gap-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
            <Select
              label="Muhokama tili"
              value={draft.language}
              onChange={(e) => set({ language: e.target.value })}
              options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
            />
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-ink">Janrlar</legend>
              <div className="flex flex-wrap gap-2">
                {genres.map((g) => {
                  const on = draft.genreIds.includes(g.id);
                  return (
                    <Chip
                      key={g.id}
                      size="sm"
                      selected={on}
                      onClick={() => set({ genreIds: on ? draft.genreIds.filter((x) => x !== g.id) : [...draft.genreIds, g.id] })}
                    >
                      {g.name}
                    </Chip>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>
      </div>

      <RadioCards<ClubType>
        className="mt-8"
        label="Kim qo'shila oladi?"
        value={draft.privacy}
        onChange={(v) => set({ privacy: v })}
        options={[
          { value: "public", label: "Ochiq", description: "Har kim ko'radi va darhol qo'shiladi." },
          { value: "private", label: "Yopiq", badge: "Tavsiya", description: "Klub ro'yxatda ko'rinadi, qo'shilish uchun so'rov yuboriladi va siz tasdiqlaysiz." },
          { value: "secret", label: "Maxfiy", description: "Ro'yxatda ko'rinmaydi. Faqat taklif havolasi orqali kiriladi." },
        ]}
      />
    </Card>
  );
}
