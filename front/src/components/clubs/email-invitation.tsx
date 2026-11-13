"use client";

import { MailX } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, Button, ButtonLink, EmptyState, useToast } from "@/components/ui";
import { api, type ClubCard, type GetInvitation } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { InviteCard } from "./invite-card";
import { expiryNote } from "./invite-landing";

/** Minimal card when the club itself cannot be loaded (e.g. secret club before accepting). */
function cardFromInvitation(inv: GetInvitation): ClubCard {
  return {
    id: inv.club_id,
    name: inv.club_name ?? "Klub",
    description: null,
    club_type: "secret",
    cover: null,
    language: null,
    owner_id: 0,
    owner_username: null,
    genres: [],
    is_archived: false,
    member_cap: 0,
    member_count: 0,
    created_at: inv.created_at,
    current_book: null,
    language_codes: [],
    active_this_week: false,
    cover_tone: null,
  };
}

const STATUS_TEXT: Record<Exclude<GetInvitation["status"], "pending">, string> = {
  accepted: "Siz bu taklifni qabul qilgansiz.",
  declined: "Siz bu taklifni rad etgansiz.",
  expired: "Taklif muddati tugagan. Klub a'zosidan yangisini so'rang.",
};

/**
 * /club_invite?token=… — a personal invitation from the email the backend
 * sends (path set by the backend). Needs the invited user to be signed in.
 */
export function EmailInvitation() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const data = useQuery(async () => {
    const invitation = await api.invitations.byToken(token);
    const club = await api.clubs.get(invitation.club_id).catch(() => cardFromInvitation(invitation));
    return { invitation, club };
  }, [token]);

  if (data.loading && !data.data) return <div className="h-[28rem] animate-pulse rounded-card bg-surface-sunken/60" />;

  if (!data.data) {
    return (
      <EmptyState
        icon={<MailX />}
        title="Taklif topilmadi"
        description="Havola yaroqsiz yoki boshqa akkaunt uchun yuborilgan. Taklif kelgan pochta bilan kirganingizni tekshiring."
        action={<ButtonLink href="/davra">Klublarga qaytish</ButtonLink>}
      />
    );
  }

  const { invitation, club } = data.data;
  const pending = invitation.status === "pending";

  async function act(kind: "accept" | "decline") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "accept") {
        await api.invitations.accept(invitation.id);
        toast.success("Klubga qo'shildingiz", club.name);
        router.push(`/davra/${club.id}`);
      } else {
        await api.invitations.decline(invitation.id);
        toast.show({ title: "Taklif rad etildi" });
        router.push("/davra");
      }
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(null);
    }
  }

  return (
    <>
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <InviteCard
        inviterName={invitation.invited_by_username ? `@${invitation.invited_by_username}` : null}
        inviter={{ id: invitation.invited_by_id, username: invitation.invited_by_username }}
        sentAt={invitation.created_at}
        club={club}
        actions={
          <>
            <Button size="lg" onClick={() => act("accept")} loading={busy === "accept"} disabled={!!busy}>
              Qabul qilish
            </Button>
            <Button size="lg" variant="secondary" onClick={() => act("decline")} loading={busy === "decline"} disabled={!!busy}>
              Rad etish
            </Button>
          </>
        }
        aside={expiryNote(invitation.expires_at)}
        notice={
          pending ? undefined : (
            <Alert
              tone={invitation.status === "accepted" ? "success" : "warning"}
              action={
                invitation.status === "accepted" ? (
                  <ButtonLink href={`/davra/${club.id}`} variant="secondary" size="sm">
                    Klubga o&apos;tish
                  </ButtonLink>
                ) : undefined
              }
            >
              {STATUS_TEXT[invitation.status as keyof typeof STATUS_TEXT]}
            </Alert>
          )
        }
      />
    </>
  );
}
