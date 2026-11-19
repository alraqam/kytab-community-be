"use client";

import { BarChart3, Bell, Bookmark, Check, Clock, MessageSquare, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DateTile, IconBubble, LockedPreview, MilestoneTag } from "@/components/social/bits";
import { Avatar, Button, ButtonLink, ClubAvatar, useToast } from "@/components/ui";
import { api, type NotificationView } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { formatDate, formatRelative, formatTime } from "@/lib/format";
import { notificationText } from "@/lib/notifications/messages";
import { paths } from "@/lib/social/paths";

/** Bolds the actor and club names, and a leading "Eslatma:" style label. */
function Emphasized({ text, names }: { text: string; names: string[] }) {
  const parts: ReactNode[] = [];
  let rest = text;
  const colon = rest.indexOf(":");
  if (colon > 0 && colon < 28) {
    parts.push(<b key="lead" className="font-semibold text-ink">{rest.slice(0, colon + 1)}</b>);
    rest = rest.slice(colon + 1);
  } else {
    // "2-bosqich muddati — 10-noyabr. Jadvalga ko'ra …": the first sentence is the headline.
    const dot = rest.search(/\.\s/);
    if (/^\d+-bosqich/.test(rest) && dot > 0) {
      parts.push(<b key="lead" className="font-semibold text-ink">{rest.slice(0, dot + 1)}</b>);
      rest = rest.slice(dot + 1);
    }
  }
  const valid = names.filter(Boolean).sort((a, b) => b.length - a.length);
  if (valid.length === 0) return <>{parts}{rest}</>;
  const re = new RegExp(`(${valid.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  rest.split(re).forEach((chunk, i) =>
    parts.push(valid.includes(chunk) ? <b key={i} className="font-semibold text-ink">{chunk}</b> : chunk),
  );
  return <>{parts}</>;
}

function Media({ n }: { n: NotificationView }) {
  const actor = n.actor_fullname || n.actor_username;
  switch (n.category) {
    case "club_invite":
      return n.club_name ? <ClubAvatar name={n.club_name} size="sm" /> : <IconBubble><UserPlus /></IconBubble>;
    case "event_reminder":
      return <DateTile date={n.starts_at ?? n.created_at} />;
    case "milestone_date_reached":
      return <IconBubble><Clock /></IconBubble>;
    case "poll_opening":
    case "poll_closing":
      return <IconBubble tone="violet"><BarChart3 /></IconBubble>;
    case "join_approval":
      return <IconBubble tone="success"><Check /></IconBubble>;
    case "discussion_prompt":
    case "milestone_opened":
      return <IconBubble><MessageSquare /></IconBubble>;
    default:
      return actor ? <Avatar name={actor} size="md" /> : <IconBubble><Bell /></IconBubble>;
  }
}

/** "1 soat oldin", or "kecha, 19:00" / "3-noyabr" for older ones. */
function when(iso: string): string {
  const rel = formatRelative(iso);
  if (rel === "kecha") return `kecha, ${formatTime(iso)}`;
  if (/kun oldin$/.test(rel) || /^\d+-[a-z]+$/.test(rel)) return formatDate(iso);
  return rel;
}

const violetCategories = new Set(["event_reminder", "poll_opening", "poll_closing"]);

interface Props {
  n: NotificationView;
  onRead(id: number): void;
}

export function NotificationItem({ n, onRead }: Props) {
  const toast = useToast();
  const [declined, setDeclined] = useState(false);
  const [busy, setBusy] = useState(false);
  const violet = violetCategories.has(n.category);
  const read = () => !n.is_read && onRead(n.id);

  async function decline() {
    if (n.object_id == null) return;
    setBusy(true);
    try {
      await api.invitations.decline(n.object_id);
      setDeclined(true);
      read();
      toast.show({ title: "Taklif rad etildi" });
    } catch (e) {
      toast.error("Rad etib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const clubId = n.club_id;
  let actions: ReactNode = null;
  if (n.category === "club_invite" && clubId != null) {
    actions = declined ? (
      <p className="text-sm font-semibold text-muted">Rad etildi</p>
    ) : (
      <>
        <ButtonLink href={paths.club(clubId)} size="sm" onClick={read}>
          Ko&apos;rish
        </ButtonLink>
        <Button size="sm" variant="secondary" loading={busy} onClick={decline}>
          Rad etish
        </Button>
      </>
    );
  } else if (n.category === "event_reminder" && clubId != null && n.object_id != null) {
    actions = (
      <ButtonLink href={paths.event(clubId, n.object_id)} size="sm" className="bg-violet text-on-dark hover:bg-violet/90" onClick={read}>
        Tafsilotlar
      </ButtonLink>
    );
  } else if (n.category === "milestone_date_reached" && clubId != null) {
    actions = (
      <ButtonLink href={paths.clubProgress(clubId)} size="sm" variant="soft" leftIcon={<Bookmark className="size-4" />} onClick={read}>
        Qayergacha o&apos;qidim?
      </ButtonLink>
    );
  } else if ((n.category === "poll_opening" || n.category === "poll_closing") && clubId != null && n.object_id != null) {
    actions = (
      <ButtonLink href={paths.poll(clubId, n.object_id)} size="sm" className="bg-violet text-on-dark hover:bg-violet/90" onClick={read}>
        {n.category === "poll_opening" ? "Ovoz berish" : "Natijalar"}
      </ButtonLink>
    );
  } else if ((n.category === "discussion_prompt" || n.category === "milestone_opened") && clubId != null) {
    actions = (
      <ButtonLink href={paths.discussions(clubId)} size="sm" variant="soft" onClick={read}>
        Muhokamaga o&apos;tish
      </ButtonLink>
    );
  } else if (n.category === "join_request" && clubId != null) {
    actions = (
      <ButtonLink href={`${paths.club(clubId)}/azolar`} size="sm" variant="soft" onClick={read}>
        So&apos;rovlarni ko&apos;rish
      </ButtonLink>
    );
  } else if (n.object_type === "work" && n.object_id != null) {
    actions = (
      <ButtonLink href={paths.book(n.object_id)} size="sm" variant="soft" onClick={read}>
        Kitobni ko&apos;rish
      </ButtonLink>
    );
  } else if (n.category === "join_approval" && clubId != null) {
    actions = (
      <ButtonLink href={paths.club(clubId)} size="sm" variant="soft" onClick={read}>
        Klubga o&apos;tish
      </ButtonLink>
    );
  }

  const text = notificationText(n);
  const names = [n.actor_fullname ?? "", n.actor_username ?? "", n.club_name ?? ""];
  const actorHref = n.actor_username || n.actor_id != null ? paths.profile({ id: n.actor_id, username: n.actor_username }) : null;

  return (
    <article
      className={cn(
        "relative flex gap-3 rounded-card p-4 sm:gap-4 sm:p-5",
        violet ? "bg-violet-soft" : "bg-surface",
        n.is_read ? "border border-border" : !violet && "shadow-card",
      )}
    >
      <div className="pt-0.5">
        {actorHref && !["club_invite", "event_reminder"].includes(n.category) ? (
          <Link href={actorHref} aria-label={n.actor_fullname ?? n.actor_username ?? "Profil"}>
            <Media n={n} />
          </Link>
        ) : (
          <Media n={n} />
        )}
      </div>
      <div className="min-w-0 flex-1 pr-6">
        <p className="text-[0.9375rem] leading-relaxed text-text">
          <Emphasized text={text.title} names={names} />{" "}
          {n.milestone_label && <MilestoneTag label={n.milestone_label} locked={n.locked} />}
        </p>
        {text.body && !n.locked && <p className="mt-1 text-sm text-muted">{text.body}</p>}
        {n.locked && clubId != null && (
          <LockedPreview className="mt-3" href={paths.discussions(clubId)} linkLabel="Baribir ochish" />
        )}
        {n.quote && !n.locked && <p className="mt-3 border-l-2 border-border-strong pl-4 text-[0.9375rem] text-text">{n.quote}</p>}
        {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
        <p className="mt-2.5 text-xs text-muted">
          {when(n.created_at)}
          {n.club_name && n.category !== "join_approval" && ` · ${n.club_name}`}
        </p>
      </div>
      {!n.is_read && (
        <button
          type="button"
          onClick={read}
          title="O'qildi deb belgilash"
          aria-label="O'qildi deb belgilash"
          className="absolute top-4 right-3 inline-flex size-7 items-center justify-center rounded-full hover:bg-surface-muted sm:top-5 sm:right-4"
        >
          <span className="size-2.5 rounded-full bg-primary" />
        </button>
      )}
    </article>
  );
}
