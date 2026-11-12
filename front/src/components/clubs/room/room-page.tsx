"use client";

import { Lock, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { ButtonLink, EmptyState } from "@/components/ui";
import { JoinButton } from "../join-button";
import { useClubRoom } from "./room-provider";

interface RoomPageProps {
  /** Back link above the title; defaults to the club page. */
  back?: { href: string; label: string };
  width?: "default" | "narrow";
  /** "member" (default) or "manager" (owner and moderators). */
  access?: "member" | "manager";
  children: ReactNode;
  className?: string;
}

/** Plain-header page inside a club: back link, width, and the members-only gate. */
export function RoomPage({ back, width = "narrow", access = "member", children, className }: RoomPageProps) {
  const room = useClubRoom();
  const backLink = back ?? { href: `/davra/${room.clubId}`, label: room.club.name };

  let body = children;
  if (!room.isMember) {
    body = (
      <EmptyState
        icon={<Lock />}
        title="Bu bo'lim faqat a'zolar uchun"
        description="Muhokamalar, uchrashuvlar va so'rovnomalar klub a'zolariga ko'rinadi."
        action={<JoinButton club={room.club} relation="none" onJoined={room.reload} redirectOnJoin={false} />}
      />
    );
  } else if (access === "manager" && !room.isManager) {
    body = (
      <EmptyState
        icon={<ShieldCheck />}
        title="Faqat egasi va moderatorlar uchun"
        description="Bu sahifada klubni boshqarish vositalari bor."
        action={<ButtonLink href={`/davra/${room.clubId}`}>Klubga qaytish</ButtonLink>}
      />
    );
  }

  return (
    <PageShell>
      <Container width={width} className={className ?? "pt-6 pb-4 sm:pt-10"}>
        <BackLink href={backLink.href}>{backLink.label}</BackLink>
        <div className="mt-6 sm:mt-8">{body}</div>
      </Container>
    </PageShell>
  );
}
