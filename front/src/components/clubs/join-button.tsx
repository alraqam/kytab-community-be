"use client";

import { Check } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink, useToast, type ButtonSize } from "@/components/ui";
import { api, type ClubRelation, type ClubType } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { loginUrl } from "@/lib/auth/redirect";
import { useSession } from "@/lib/auth/session";
import { JoinRequestModal } from "./join-request-modal";

interface JoinButtonProps {
  club: { id: number; name: string; club_type: ClubType };
  relation: ClubRelation;
  onJoined?(relation: ClubRelation): void;
  size?: ButtonSize;
  block?: boolean;
  /** Where to go after joining an open club (default: the club page). */
  redirectOnJoin?: boolean;
  /** On a blue hero the default primary/soft buttons disappear; "hero" makes them white. */
  tone?: "default" | "hero";
  className?: string;
}

/**
 * The card / page action for a club:
 * open → "Qo'shilish", closed → "So'rov yuborish" (asks the join question),
 * member → "Klubga o'tish", request sent → disabled "So'rov yuborildi".
 * Guests are sent to sign in first.
 */
export function JoinButton({ club, relation, onJoined, size = "md", block, redirectOnJoin = true, tone = "default", className }: JoinButtonProps) {
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(false);
  const [question, setQuestion] = useState<string | null>(null);

  if (relation === "member") {
    return (
      <ButtonLink href={`/davra/${club.id}`} variant="secondary" size={size} block={block} className={className}>
        Klubga o&apos;tish
      </ButtonLink>
    );
  }
  if (relation === "pending") {
    return (
      <Button variant="secondary" size={size} block={block} className={className} disabled leftIcon={<Check className="size-4" />}>
        So&apos;rov yuborildi
      </Button>
    );
  }

  const closed = club.club_type === "private";

  async function start() {
    if (status !== "authenticated") {
      router.push(loginUrl(pathname));
      return;
    }
    if (closed) {
      setBusy(true);
      try {
        const settings = await api.clubs.joinSettings(club.id);
        setQuestion(settings.join_question);
        setModal(true);
      } catch {
        setQuestion(null);
        setModal(true);
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      await api.clubs.join(club.id);
      toast.success("Klubga qo'shildingiz", club.name);
      onJoined?.("member");
      if (redirectOnJoin) router.push(`/davra/${club.id}`);
    } catch (e) {
      toast.error("Qo'shilib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function send(answer: string) {
    setBusy(true);
    try {
      await api.clubs.requestJoin(club.id, answer || undefined);
      setModal(false);
      toast.success("So'rov yuborildi", "Javob kelganda bildirishnoma olasiz.");
      onJoined?.("pending");
    } catch (e) {
      toast.error("So'rov yuborilmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant={tone === "hero" ? "white" : closed ? "soft" : "primary"} size={size} block={block} className={className} loading={busy && !modal} onClick={start}>
        {closed ? "So'rov yuborish" : "Qo'shilish"}
      </Button>
      <JoinRequestModal
        open={modal}
        clubName={club.name}
        question={question}
        sending={busy}
        onClose={() => setModal(false)}
        onSend={send}
      />
    </>
  );
}
