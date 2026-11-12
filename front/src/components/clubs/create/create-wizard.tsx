"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Alert, Button, Stepper } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { createClub, type ClubDraft } from "@/lib/clubs/create";
import { buildSchedule, scheduleError, todayISO, addDays } from "@/lib/clubs/schedule";
import { clubStepErrors, StepClub } from "./step-club";
import { StepBook } from "./step-book";
import { StepSchedule } from "./step-schedule";
import { StepInvite } from "./step-invite";

const STEPS = ["Klub", "Kitob", "Jadval", "Taklif"];
const DRAFT_KEY = "kd.createClub.draft";

const HINTS = [
  "Klub nomi va maxfiylikni tanlang",
  "Katalogdan kitob tanlang",
  "Bosqichlar va sanalarni tekshiring",
  "Havolani do'stlaringizga yuboring",
];

function emptyDraft(): ClubDraft {
  return {
    name: "",
    description: "",
    language: "uz",
    genreIds: [],
    privacy: "private",
    tone: 1,
    book: null,
    skipBook: false,
    schedule: { start: addDays(todayISO(), 1), stages: 4, cadenceDays: 7, rows: [] },
  };
}

function loadDraft(): { draft: ClubDraft; step: number } {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as { draft: ClubDraft; step: number };
      return { draft: { ...emptyDraft(), ...saved.draft }, step: Math.min(saved.step, 2) };
    }
  } catch {
    /* ignore a broken draft */
  }
  return { draft: emptyDraft(), step: 0 };
}

/** 05 Klub yaratish (K-Create): Klub → Kitob → Jadval → Taklif. The club is created when leaving "Jadval". */
export function CreateClubWizard() {
  const router = useRouter();
  const [initial] = useState(loadDraft);
  const [draft, setDraft] = useState<ClubDraft>(initial.draft);
  const [step, setStep] = useState(initial.step);
  const [showErrors, setShowErrors] = useState(false);
  const [cover, setCover] = useState<{ file: File; url: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: number; warnings: string[] } | null>(null);
  const genres = useQuery(() => api.genres.list(), []);

  const set = useCallback((patch: Partial<ClubDraft>) => setDraft((d) => ({ ...d, ...patch })), []);

  // Keep the draft through reloads until the club is created (the image file cannot be saved).
  useEffect(() => {
    try {
      if (created) sessionStorage.removeItem(DRAFT_KEY);
      else sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, step }));
    } catch {
      /* storage unavailable */
    }
  }, [draft, step, created]);

  useEffect(() => () => (cover ? URL.revokeObjectURL(cover.url) : undefined), [cover]);

  function onCover(file: File | null) {
    setCover(file ? { file, url: URL.createObjectURL(file) } : null);
  }

  function go(next: number) {
    setShowErrors(false);
    setError(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function finish(withBook: boolean) {
    setCreating(true);
    setError(null);
    try {
      const result = await createClub({ ...draft, skipBook: !withBook }, cover?.file ?? null);
      setCreated({ id: result.club.id, warnings: result.warnings });
      go(3);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setCreating(false);
    }
  }

  function next() {
    if (step === 0) {
      const errs = clubStepErrors(draft);
      if (errs.name || errs.description) return setShowErrors(true);
      return go(1);
    }
    if (step === 1) {
      if (!draft.book) return setShowErrors(true);
      if (draft.schedule.rows.length === 0) {
        const { start, stages, cadenceDays } = draft.schedule;
        set({ schedule: { ...draft.schedule, rows: buildSchedule(draft.book.pages, stages, start, cadenceDays) } });
      }
      return go(2);
    }
    if (step === 2) {
      if (draft.book && scheduleError(draft.schedule.rows, draft.book.pages)) return setShowErrors(true);
      return void finish(true);
    }
  }

  return (
    <PageShell>
      <Container width="narrow" className="pt-2 sm:pt-6">
        <BackLink href="/davra">Klublar</BackLink>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-ink sm:text-5xl">Yangi klub yaratish</h1>
        <p className="mt-2 text-base text-muted">To&apos;rt qadam: klub, kitob, jadval va taklif. Hammasini keyin o&apos;zgartirish mumkin.</p>

        <Stepper className="mt-7" steps={STEPS} current={step} onStepClick={created ? undefined : (i) => go(i)} />

        <div className="mt-6">
          {error && (
            <Alert tone="error" className="mb-4">
              {error}
            </Alert>
          )}
          {created && created.warnings.length > 0 && step === 3 && (
            <Alert tone="warning" className="mb-4" title="Klub yaratildi, lekin hammasi saqlanmadi">
              Saqlanmadi: {created.warnings.join(", ")}. Buni keyin klub sozlamalarida qo&apos;shishingiz mumkin.
            </Alert>
          )}

          {step === 0 && <StepClub draft={draft} set={set} genres={genres.data ?? []} cover={cover} onCover={onCover} showErrors={showErrors} />}
          {step === 1 && <StepBook draft={draft} set={set} showErrors={showErrors} />}
          {step === 2 && draft.book && <StepSchedule draft={draft} set={set} showErrors={showErrors} />}
          {step === 3 && created && <StepInvite clubId={created.id} clubName={draft.name} privacy={draft.privacy} />}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="mr-auto hidden text-[0.9375rem] text-muted sm:block">{HINTS[step]}</p>
          {step === 3 && created ? (
            <Button size="lg" rightIcon={<ChevronRight className="size-4" />} onClick={() => router.push(`/davra/${created.id}`)}>
              Klub sahifasiga o&apos;tish
            </Button>
          ) : (
            <>
              {step === 1 && (
                <Button variant="ghost" size="lg" onClick={() => void finish(false)} disabled={creating}>
                  Keyinroq tanlayman
                </Button>
              )}
              {step > 0 && (
                <Button variant="secondary" size="lg" leftIcon={<ChevronLeft className="size-4" />} onClick={() => go(step - 1)} disabled={creating}>
                  Orqaga
                </Button>
              )}
              <Button size="lg" rightIcon={step < 2 ? <ChevronRight className="size-4" /> : undefined} onClick={next} loading={creating}>
                {step === 2 ? "Klubni yaratish" : "Davom etish"}
              </Button>
            </>
          )}
        </div>
      </Container>
    </PageShell>
  );
}
