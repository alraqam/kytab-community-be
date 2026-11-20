"use client";

import { Eye, Lock } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { Button, ButtonLink, Card, Input, useToast } from "@/components/ui";
import { api, POST_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { milestoneRange } from "@/lib/clubs/milestones";
import { PostEditor } from "./post-editor";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";

const GENERAL = "umumiy";
const FINAL = "yakuniy";

/** 08 Yangi mavzu (K-NewThread), without the subscription checkbox. `?bosqich=` preselects the stage. */
export function NewThreadPage() {
  const room = useClubRoom();
  return (
    <RoomPage back={{ href: `/davra/${room.clubId}/muhokamalar`, label: "Muhokamalar" }} width="narrow">
      {room.isMember && <NewThreadForm />}
    </RoomPage>
  );
}

function NewThreadForm() {
  const room = useClubRoom();
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const groupId = useId();
  const read = room.read;
  const milestones = read?.milestones ?? [];
  const pos = room.position;

  const defaultStage = (() => {
    const asked = params.get("bosqich");
    if (asked === GENERAL) return GENERAL;
    if (asked === FINAL && pos.finished && milestones.length) return FINAL;
    if (asked && room.isOpen(Number(asked)) && milestones.some((m) => String(m.id) === asked)) return asked;
    if (pos.finished && milestones.length) return String(milestones[milestones.length - 1].id);
    if (pos.index >= 0) return String(milestones[pos.index].id);
    return GENERAL;
  })();

  // Until the user picks one, follow the default: room data may arrive after the first render.
  const [picked, setStage] = useState<string | null>(null);
  const stage = picked ?? defaultStage;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  const progress = useQuery(
    () => (read ? api.sessions.membersProgress(room.clubId, read.session.id).catch(() => []) : Promise.resolve([])),
    [room.clubId, read?.session.id ?? 0],
  );

  const options = [
    { value: GENERAL, label: "Umumiy", meta: "spoylersiz", open: true },
    ...milestones.map((m) => ({ value: String(m.id), label: m.label, meta: room.isOpen(m.id) ? milestoneRange(milestones, m) : "siz hali yetmagansiz", open: room.isOpen(m.id) })),
    ...(milestones.length
      ? [{ value: FINAL, label: "Yakuniy", meta: pos.finished ? "kitobni tugatganlar" : "siz hali tugatmagansiz", open: pos.finished }]
      : []),
  ];

  // "Yakuniy" lives on the last milestone; only members who finished the book read it.
  const isFinal = stage === FINAL;
  const chosen = isFinal ? milestones[milestones.length - 1] : (milestones.find((m) => String(m.id) === stage) ?? null);
  const chosenIndex = chosen ? milestones.indexOf(chosen) : -1;
  const reached = isFinal
    ? (progress.data ?? []).filter((p) => p.is_finished).length
    : chosen
      ? (progress.data ?? []).filter((p) => p.is_finished || milestones.findIndex((m) => m.id === p.milestone_id) >= chosenIndex).length
      : 0;
  const others = Math.max(0, room.club.member_count - reached);

  const titleError = !title.trim() ? "Sarlavha yozing" : null;
  const bodyError = !body.trim() ? "Fikringizni yozing" : body.length > POST_BODY_MAX ? `${POST_BODY_MAX} belgidan oshmasin` : null;

  async function submit() {
    setShowErrors(true);
    if (titleError || bodyError) return;
    setSaving(true);
    try {
      const thread = await api.threads.create(room.clubId, {
        title: title.trim(),
        milestone: chosen && read ? { sessionId: read.session.id, milestoneId: chosen.id } : null,
        final: isFinal,
      });
      await api.threads.createPost(thread, room.clubId, { title: thread.title, body: body.trim(), is_spoiler: spoiler });
      toast.success("Mavzu joylandi");
      router.push(`/davra/${room.clubId}/muhokamalar/${thread.id}`);
    } catch (e) {
      toast.error("Joylab bo'lmadi", authErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">Yangi mavzu</h1>
      <p className="mt-2 text-[0.9375rem] text-muted">{[room.club.name, read?.work?.canonical_title ?? read?.session.work_title].filter(Boolean).join(" · ")}</p>

      <Card padding="lg" className="mt-8">
        <fieldset>
          <legend className="mb-3 text-sm font-semibold text-ink">
            Qaysi bosqich haqida? <span className="text-danger">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {options.map((o) => {
              const checked = stage === o.value;
              return (
                <label
                  key={o.value}
                  className={cn(
                    "relative flex cursor-pointer flex-col rounded-panel border bg-surface px-3.5 py-3 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--c-focus)]",
                    checked ? "border-primary ring-1 ring-primary" : "border-border hover:border-border-strong",
                    !o.open && "cursor-not-allowed bg-surface-muted opacity-60",
                  )}
                >
                  <input type="radio" name={groupId} value={o.value} checked={checked} disabled={!o.open} onChange={() => setStage(o.value)} className="sr-only" />
                  <span className="flex items-center gap-2 text-[0.9375rem] font-semibold text-ink">
                    {o.open ? (
                      <span aria-hidden className={cn("inline-flex size-4 shrink-0 items-center justify-center rounded-full border-2 bg-surface", checked ? "border-primary" : "border-border-strong")}>
                        {checked && <span className="size-2 rounded-full bg-primary" />}
                      </span>
                    ) : (
                      <Lock className="size-3.5 shrink-0 text-muted" aria-hidden />
                    )}
                    {o.label}
                  </span>
                  <span className="mt-1 text-xs text-muted">{o.meta}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <p className="mt-4 flex items-start gap-2.5 rounded-panel bg-primary-soft px-4 py-3 text-[0.8125rem] leading-relaxed text-primary">
          <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <b className="font-semibold">Kim ko&apos;radi:</b>{" "}
            {isFinal
              ? `Kitobni tugatgan ${reached} a'zo matnni darhol ko'radi.${others > 0 ? ` Qolgan ${others} kishi faqat sarlavhani ko'radi — matn ular kitobni tugatganda ochiladi.` : ""}`
              : chosen
              ? `${chosen.label}ga yetgan ${reached} a'zo matnni darhol ko'radi.${others > 0 ? ` Qolgan ${others} kishi faqat sarlavhani ko'radi — matn ular ${chosen.boundary_type === "page" ? `${chosen.boundary_value}-betga` : `${chosen.label}ga`} yetganda ochiladi.` : ""}`
              : "Umumiy mavzular spoylersiz — barcha a'zolar darhol o'qiydi. Kitob voqealarini bu yerda ochmang."}
          </span>
        </p>

        <Input
          className="mt-6"
          label="Sarlavha"
          value={title}
          maxLength={THREAD_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Masalan: Hasanali obrazi: sodiqlikmi yoki qaramlikmi?"
          hint="Sarlavhada spoyler bo'lmasin — u hammaga ko'rinadi."
          error={showErrors ? titleError : undefined}
        />

        <div className="mt-6">
          <PostEditor
            value={body}
            onChange={setBody}
            spoiler={spoiler}
            onSpoiler={setSpoiler}
            rows={8}
            placeholder="Fikringizni yozing…"
            error={showErrors ? bodyError : null}
          />
        </div>
      </Card>

      <div className="mt-6 flex justify-end gap-3">
        <ButtonLink href={`/davra/${room.clubId}/muhokamalar`} variant="secondary" size="lg">
          Bekor qilish
        </ButtonLink>
        <Button size="lg" loading={saving} onClick={submit}>
          Joylash
        </Button>
      </div>
    </>
  );
}
