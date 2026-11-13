"use client";

import { Link2Off, LogIn } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Alert, Button, ButtonLink, EmptyState, useToast } from "@/components/ui";
import { api, ApiError, type InviteLinkStatus } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { loginUrl } from "@/lib/auth/redirect";
import { useSession } from "@/lib/auth/session";
import { daysUntil } from "@/lib/format";
import { InviteCard } from "./invite-card";

const DEAD_LINK: Record<Exclude<InviteLinkStatus, "active">, { title: string; text: string }> = {
  expired: { title: "Taklif muddati tugagan", text: "Bu havola endi ishlamaydi. Sizni taklif qilgan odamdan yangisini so'rang." },
  revoked: { title: "Taklif bekor qilingan", text: "Klub egasi bu havolani o'chirib qo'ygan. Yangi havola so'rang." },
  used_up: { title: "Taklif limiti tugagan", text: "Bu havoladan belgilangan miqdordagi kishi foydalanib bo'lgan." },
};

export function expiryNote(expiresAt: string | null): string {
  if (!expiresAt) return "Muddatsiz taklif";
  const days = daysUntil(expiresAt);
  if (days <= 0) return "Taklif bugun tugaydi";
  return `Taklif ${days} kundan keyin tugaydi`;
}

/** /davra/t/[code] — landing page of a shareable invite link. */
export function InviteLanding({ code }: { code: string }) {
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const landing = useQuery(() => api.invites.resolve(code), [code, status]);
  const relation = useQuery(
    () => (status === "authenticated" && landing.data ? api.clubs.relation(landing.data.club.id) : Promise.resolve("none" as const)),
    [status, landing.data?.club.id],
  );
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (landing.loading && !landing.data) {
    return (
      <Shell>
        <div className="h-[30rem] animate-pulse rounded-card bg-surface-sunken/60" />
      </Shell>
    );
  }

  if (!landing.data) {
    const notFound = landing.error instanceof ApiError && landing.error.status === 404;
    return (
      <Shell>
        <EmptyState
          icon={<Link2Off />}
          title={notFound ? "Taklif havolasi topilmadi" : "Taklifni ochib bo'lmadi"}
          description={notFound ? "Havolani to'liq nusxalaganingizni tekshiring yoki yangisini so'rang." : authErrorMessage(landing.error)}
          action={<ButtonLink href="/davra">Klublarga qaytish</ButtonLink>}
        />
      </Shell>
    );
  }

  const { link, club, join_question, progress, member_names } = landing.data;
  const closed = club.club_type === "private";
  const inviter = link.created_by_fullname ?? link.created_by_username;
  const dead = link.status !== "active" ? DEAD_LINK[link.status] : null;
  const isMember = relation.data === "member";
  const isPending = relation.data === "pending";

  async function accept() {
    if (status !== "authenticated") {
      router.push(loginUrl(pathname));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.invites.use(code, answer.trim() || undefined);
      if (result === "member") {
        toast.success("Klubga qo'shildingiz", club.name);
        router.push(`/davra/${club.id}`);
      } else {
        toast.success("So'rov yuborildi", "Javob kelganda bildirishnoma olasiz.");
        relation.reload();
        setBusy(false);
      }
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  }

  function decline() {
    toast.show({ title: "Taklif rad etildi" });
    router.push("/davra");
  }

  let actions: React.ReactNode;
  if (isMember) {
    actions = (
      <>
        <ButtonLink href={`/davra/${club.id}`} size="lg">
          Klubga o&apos;tish
        </ButtonLink>
        <span className="text-[0.9375rem] text-muted">Siz bu klub a&apos;zosisiz.</span>
      </>
    );
  } else if (isPending) {
    actions = <span className="text-[0.9375rem] font-semibold text-success">So&apos;rovingiz yuborilgan. Javobni kuting.</span>;
  } else if (status === "guest") {
    actions = (
      <ButtonLink href={loginUrl(pathname)} size="lg" leftIcon={<LogIn className="size-4" />}>
        Kirib, {closed ? "so'rov yuborish" : "qo'shilish"}
      </ButtonLink>
    );
  } else {
    actions = (
      <>
        <Button size="lg" onClick={accept} loading={busy} disabled={closed && !!join_question && !answer.trim()}>
          {closed ? "So'rov yuborish" : "Qo'shilish"}
        </Button>
        <Button size="lg" variant="secondary" onClick={decline}>
          Rad etish
        </Button>
      </>
    );
  }

  return (
    <Shell>
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <InviteCard
        inviterName={inviter}
        inviter={{ id: link.created_by_id, username: link.created_by_username }}
        sentAt={link.created_at}
        club={club}
        progress={progress}
        memberNames={member_names}
        question={closed && !isMember && !isPending && status === "authenticated" ? join_question : null}
        answer={answer}
        onAnswer={setAnswer}
        actions={actions}
        aside={!isMember && !isPending ? expiryNote(link.expires_at) : undefined}
        notice={
          dead && !isMember ? (
            <Alert tone="warning" title={dead.title} action={<ButtonLink href="/davra" variant="secondary" size="sm">Klublar</ButtonLink>}>
              {dead.text}
            </Alert>
          ) : undefined
        }
      />
      {!dead && !isMember && (
        <p className="mt-5 text-center text-[0.9375rem] text-muted">
          {closed
            ? `Taklif ${inviter ?? "a'zo"} orqali kelgani uchun so'rovingiz navbatda birinchi turadi. Javob kelganda bildirishnoma olasiz.`
            : "Qo'shilganingizdan so'ng klub sahifasiga o'tasiz."}
        </p>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <PageShell>
      <Container width="narrow" className="pt-2 sm:pt-6">
        <BackLink href="/davra" className="mb-6">
          Klublar
        </BackLink>
        {children}
      </Container>
    </PageShell>
  );
}
