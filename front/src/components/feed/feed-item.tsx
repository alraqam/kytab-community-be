"use client";

import { BarChart3, Check, Square, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DateTile, IconBubble, LockedPreview, MilestoneTag, Stars } from "@/components/social/bits";
import { Button, ButtonLink, Card, SpoilerBlock, useToast } from "@/components/ui";
import { api, type ClubActivityItem, type FeedItemView } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { formatRelative, formatUntil, formatWeekdayTime } from "@/lib/format";
import { paths } from "@/lib/social/paths";
import { UserAvatar } from "@/components/social/user-avatar";

/** One row of the merged feed: a club summary or a followed user's activity. */
export type FeedEntry = { source: "club"; item: ClubActivityItem } | { source: "follow"; item: FeedItemView; key: string };

const name = (fullname: string | null | undefined, username: string | null | undefined) => fullname || (username ? `@${username}` : "Kitobxon");

function Shell({ media, meta, tone = "default", children }: { media: ReactNode; meta: ReactNode; tone?: "default" | "violet"; children: ReactNode }) {
  return (
    <Card tone={tone} padding="none" className={cn("flex gap-3 p-4 sm:gap-4 sm:p-5", tone === "violet" && "bg-violet-soft")}>
      <div className="pt-0.5">{media}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[0.8125rem] text-muted">{meta}</p>
        {children}
      </div>
    </Card>
  );
}

function ClubMeta({ clubId, clubName, at }: { clubId: number; clubName: string; at: string }) {
  return (
    <>
      <Link href={paths.club(clubId)} className="font-semibold text-primary hover:underline">
        {clubName}
      </Link>{" "}
      · {formatRelative(at)}
    </>
  );
}

function Person({ id, username, fullname }: { id: number | null; username: string | null; fullname: string | null }) {
  const label = name(fullname, username);
  if (!username && id == null) return <b className="font-semibold text-ink">{label}</b>;
  return (
    <Link href={paths.profile({ id, username })} className="font-semibold text-ink hover:underline">
      {label}
    </Link>
  );
}

function PersonAvatar({ id, fullname, username }: { id?: number | null; fullname: string | null; username: string | null }) {
  return <UserAvatar userId={id} username={username} name={name(fullname, username).replace("@", "")} size="md" />;
}

const line = "mt-1 text-[0.9375rem] leading-relaxed text-text sm:text-base";

/* ---------- club items ---------- */

function EventActions({ item }: { item: Extract<ClubActivityItem, { kind: "event" }> }) {
  const toast = useToast();
  const [rsvp, setRsvp] = useState(item.my_rsvp);
  const [busy, setBusy] = useState<string | null>(null);

  async function answer(status: "yes" | "maybe") {
    setBusy(status);
    try {
      await api.feed.rsvp(item.club_id, item.event_id, status);
      setRsvp(status);
      toast.success(status === "yes" ? "Siz boryapsiz" : "Javobingiz saqlandi", item.event_title);
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const going = item.going_count - (item.my_rsvp === "yes" ? 1 : 0) + (rsvp === "yes" ? 1 : 0);
  return (
    <>
      <p className="mt-0.5 text-sm text-violet">
        {formatWeekdayTime(item.start_at)} · {going} kishi boradi
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={rsvp === "yes" ? "dark" : rsvp ? "white" : "dark"}
          loading={busy === "yes"}
          leftIcon={rsvp === "yes" ? <Check className="size-4" /> : undefined}
          aria-pressed={rsvp === "yes"}
          onClick={() => answer("yes")}
        >
          Boraman
        </Button>
        <Button
          size="sm"
          variant={rsvp === "maybe" ? "dark" : "white"}
          loading={busy === "maybe"}
          leftIcon={rsvp === "maybe" ? <Check className="size-4" /> : undefined}
          aria-pressed={rsvp === "maybe"}
          onClick={() => answer("maybe")}
          className={rsvp === "maybe" ? undefined : "text-ink"}
        >
          Balki
        </Button>
        <ButtonLink href={paths.event(item.club_id, item.event_id)} size="sm" variant="ghost" className="text-violet hover:bg-surface">
          Batafsil
        </ButtonLink>
      </div>
    </>
  );
}

function ClubItem({ item }: { item: ClubActivityItem }) {
  const meta = <ClubMeta clubId={item.club_id} clubName={item.club_name} at={item.created_at} />;
  const actor = <Person id={item.actor_id} username={item.actor_username} fullname={item.actor_fullname} />;
  const avatar = <PersonAvatar id={item.actor_id} fullname={item.actor_fullname} username={item.actor_username} />;

  switch (item.kind) {
    case "thread": {
      const others = item.participant_names.join(", ");
      return (
        <Shell media={avatar} meta={meta}>
          <p className={line}>
            {actor} yangi mavzu ochdi {item.milestone_label && <MilestoneTag label={item.milestone_label} />}
          </p>
          <Link
            href={paths.thread(item.club_id, item.thread_id)}
            className="mt-1.5 block text-base font-semibold text-ink hover:text-primary sm:text-lg"
          >
            {item.thread_title}
          </Link>
          <p className="mt-1.5 text-[0.8125rem] text-muted">
            {item.reply_count} javob{others && ` · ${others} va boshqalar`}
          </p>
        </Shell>
      );
    }
    case "milestone_opened":
      return (
        <Shell media={<IconBubble><Square /></IconBubble>} meta={meta}>
          <p className={line}>
            <b className="font-semibold text-ink">Yangi bosqich boshlandi: {item.milestone_label}.</b>{" "}
            {item.reached
              ? `Siz u yerga yetdingiz — ${item.thread_count} ta yangi mavzu sizni kutmoqda.`
              : "Siz hali yetmadingiz — muhokamalar spoylersiz yopiq turadi."}
          </p>
          <ButtonLink href={paths.discussions(item.club_id)} variant="soft" size="sm" className="mt-3">
            Muhokamalarga o&apos;tish
          </ButtonLink>
        </Shell>
      );
    case "post":
      return (
        <Shell media={avatar} meta={meta}>
          <p className={line}>
            {actor} «
            <Link href={paths.thread(item.club_id, item.thread_id)} className="hover:text-primary hover:underline">
              {item.thread_title}
            </Link>
            » mavzusida yozdi {item.milestone_label && <MilestoneTag label={item.milestone_label} locked={item.locked} />}
          </p>
          {item.locked || !item.body ? (
            <LockedPreview
              className="mt-3"
              note={item.unlock_page ? `${item.unlock_page}-betga yetganingizda ochiladi` : "Bosqichga yetganingizda ochiladi"}
            />
          ) : (
            <p className="mt-2 rounded-panel bg-surface-muted px-4 py-3 text-[0.9375rem] text-text">{item.body}</p>
          )}
        </Shell>
      );
    case "event":
      return (
        <Shell media={<DateTile date={item.start_at} />} meta={meta} tone="violet">
          <Link href={paths.event(item.club_id, item.event_id)} className="mt-1 block text-base font-semibold text-ink hover:underline">
            {item.event_title}
          </Link>
          <EventActions item={item} />
        </Shell>
      );
    case "poll":
      return (
        <Shell media={<IconBubble tone="violet"><BarChart3 /></IconBubble>} meta={meta} tone="violet">
          <p className={line}>
            <b className="font-semibold text-ink">So&apos;rovnoma ochildi:</b> {item.poll_title} {item.candidate_count} nomzod,{" "}
            {formatUntil(item.closes_at)}.
          </p>
          <ButtonLink
            href={paths.poll(item.club_id, item.poll_id)}
            size="sm"
            className="mt-3 bg-violet text-on-dark hover:bg-violet/90"
          >
            {item.voted ? "Natijalar" : "Ovoz berish"}
          </ButtonLink>
        </Shell>
      );
    case "finished":
      return (
        <Shell media={avatar} meta={meta}>
          <p className={line}>
            {actor} «
            <Link href={paths.book(item.work_id)} className="hover:text-primary hover:underline">
              {item.work_title}
            </Link>
            »ni tugatdi{item.rating ? ` va ${String(item.rating).replace(".", ",")} yulduz qo'ydi` : ""}.
          </p>
        </Shell>
      );
  }
}

/* ---------- followed users ---------- */

function FollowItem({ item }: { item: FeedItemView }) {
  const [shown, setShown] = useState(false);
  const meta = <>Kuzatayotganingiz · {formatRelative(item.created_at)}</>;
  const actor = <Person id={item.actor_id} username={item.actor_username} fullname={item.actor_fullname ?? null} />;

  if (item.type === "club") {
    return (
      <Shell media={<IconBubble tone="success"><UserPlus /></IconBubble>} meta={meta}>
        <p className={line}>
          {actor}{" "}
          {item.club_id ? (
            <Link href={paths.club(item.club_id)} className="font-semibold text-primary hover:underline">
              {item.club_name}
            </Link>
          ) : (
            item.club_name
          )}{" "}
          klubiga qo&apos;shildi.
        </p>
      </Shell>
    );
  }

  // The real feed does not say whether a review has spoilers yet, so unknown = hidden.
  const safe = item.contains_spoiler === false;
  return (
    <Shell media={<PersonAvatar id={item.actor_id} fullname={item.actor_fullname ?? null} username={item.actor_username} />} meta={meta}>
      <p className={line}>
        {actor} «
        {item.work_id ? (
          <Link href={paths.book(item.work_id)} className="hover:text-primary hover:underline">
            {item.work_title}
          </Link>
        ) : (
          item.work_title
        )}
        » haqida fikr yozdi {item.rating != null && <Stars value={item.rating} className="ml-1" />}
      </p>
      {item.body &&
        (safe ? (
          <p className="mt-2 line-clamp-3 rounded-panel bg-surface-muted px-4 py-3 text-[0.9375rem] text-text">{item.body}</p>
        ) : (
          <SpoilerBlock className="mt-3" revealed={shown} onReveal={() => setShown(true)} revealLabel="Fikrni ochish">
            <p className="mt-2 rounded-panel bg-surface-muted px-4 py-3 text-[0.9375rem] text-text">{item.body}</p>
          </SpoilerBlock>
        ))}
      {item.work_id && item.review_id && (
        <Link href={paths.review(item.work_id, item.review_id)} className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">
          Fikrni ko&apos;rish
        </Link>
      )}
    </Shell>
  );
}

export function FeedItemCard({ entry }: { entry: FeedEntry }) {
  return entry.source === "club" ? <ClubItem item={entry.item} /> : <FollowItem item={entry.item} />;
}
