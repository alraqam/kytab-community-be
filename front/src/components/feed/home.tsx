"use client";

import { ChevronLeft, ChevronRight, Newspaper, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { BookCover, Button, ButtonLink, Card, ClubAvatar, EmptyState, ProgressBar, Segmented } from "@/components/ui";
import { api, type ClubActivityItem, type CurrentReading, type HomeSummary } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { FullPageSpinner } from "@/lib/auth/guards";
import { useSession } from "@/lib/auth/session";
import { clubMeta } from "@/lib/clubs/labels";
import { useClubRelations } from "@/lib/clubs/use-relations";
import { daysUntil, getParts } from "@/lib/format";
import { paths } from "@/lib/social/paths";
import { JoinButton } from "@/components/clubs/join-button";
import { ItemSkeleton } from "@/components/social/bits";
import { FeedItemCard, type FeedEntry } from "./feed-item";
import { FirstRun } from "./first-run";
import { GuestHome } from "./guest-home";

type Tab = "all" | "discussions" | "events";

const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "Hammasi" },
  { value: "discussions", label: "Muhokamalar" },
  { value: "events", label: "Uchrashuvlar" },
];

const DISCUSSION_KINDS: ClubActivityItem["kind"][] = ["thread", "post", "milestone_opened"];
const PAGE = 20;

function greeting(): string {
  const h = getParts(new Date()).hour;
  if (h >= 5 && h < 11) return "Xayrli tong";
  if (h >= 11 && h < 17) return "Xayrli kun";
  if (h >= 17 && h < 23) return "Xayrli kech";
  return "Xayrli tun";
}

/** "Klublaringizda 7 ta yangi fikr va bitta yangi so'rovnoma bor." */
function newsLine(s: HomeSummary | undefined): string {
  if (!s) return "";
  if (s.clubs.length === 0) return "Klubga qo'shiling — yangiliklar shu yerda paydo bo'ladi.";
  const parts: string[] = [];
  if (s.new_posts > 0) parts.push(`${s.new_posts} ta yangi fikr`);
  if (s.new_polls > 0) parts.push(s.new_polls === 1 ? "bitta yangi so'rovnoma" : `${s.new_polls} ta yangi so'rovnoma`);
  if (parts.length === 0) return "Klublaringizda yangi xabar yo'q — kitobingizga qayting.";
  return `Klublaringizda ${parts.join(" va ")} bor.`;
}

/** One book: cover, title, stage (club) or pages (personal), progress and "Belgilash". */
function ReadingSlide({ book }: { book: CurrentReading }) {
  const days = book.target_date ? Math.max(0, daysUntil(book.target_date)) : null;
  const detail =
    book.club_id != null
      ? [book.milestone_label, book.target_page ? `${book.target_page}-betgacha` : null, days != null ? `${days} kun` : null].filter(Boolean).join(" · ")
      : book.total_pages
        ? `${book.pages_read ?? 0} / ${book.total_pages} bet`
        : `${book.progress}%`;
  const href = book.club_id != null ? paths.clubProgress(book.club_id) : paths.book(book.work_id);
  return (
    <div className="flex items-center gap-4 p-4 sm:p-5">
      <BookCover title={book.work_title} author={book.author} src={book.cover_url} size="xs" className="h-[4.5rem] w-12" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.6875rem] font-bold tracking-wider text-white/75 uppercase">
          <span className="hidden sm:inline">Hozir o&apos;qiyapsiz · </span>
          {book.club_name ?? "Shaxsiy o'qish"}
        </p>
        <p className="truncate text-base font-semibold">{book.work_title}</p>
        <p className="truncate text-[0.8125rem] text-white/85">{detail}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/25" role="progressbar" aria-label={`${book.work_title}: o'qish jarayoni`} aria-valuenow={book.progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-white" style={{ width: `${book.progress}%` }} />
        </div>
      </div>
      <ButtonLink href={href} variant="white" size="sm" className="hidden xs:inline-flex sm:h-11 sm:px-5">
        Belgilash
      </ButtonLink>
    </div>
  );
}

/**
 * "Hozir o'qiyapsiz" on the home hero: one book at a time. Phones swipe (scroll-snap);
 * dots below show how many there are, with arrows next to them from `sm` up.
 */
function ReadingCarousel({ books }: { books: CurrentReading[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // Slide an arrow/dot is scrolling to; scroll events on the way there are ignored.
  const target = useRef<number | null>(null);
  const many = books.length > 1;

  function go(i: number) {
    const el = track.current;
    if (!el) return;
    const next = (i + books.length) % books.length;
    target.current = next;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setIndex(next);
  }

  return (
    <section aria-roledescription="karusel" aria-label="Hozir o'qiyotgan kitoblaringiz" className="w-full lg:max-w-[26rem]">
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          if (target.current !== null) {
            if (i === target.current) target.current = null;
            return;
          }
          if (i !== index) setIndex(i);
        }}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-[1.5rem] bg-on-hero-soft backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {books.map((b, i) => (
          <div
            key={`${b.club_id ?? "p"}-${b.work_id}`}
            role="group"
            aria-roledescription="slayd"
            aria-label={`${i + 1} / ${books.length}: ${b.work_title}`}
            aria-hidden={many && i !== index ? true : undefined}
            className="w-full shrink-0 snap-center"
          >
            <ReadingSlide book={b} />
          </div>
        ))}
      </div>
      {many && (
        <div className="mt-2.5 flex items-center justify-center gap-2">
          <button type="button" onClick={() => go(index - 1)} aria-label="Oldingi kitob" className="hidden size-7 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white sm:inline-flex">
            <ChevronLeft className="size-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {books.map((b, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`${i + 1}-kitob: ${b.work_title}`}
                aria-current={i === index ? "true" : undefined}
                className="flex size-5 items-center justify-center"
              >
                <span className={cn("block h-1.5 rounded-full transition-all", i === index ? "w-4 bg-white" : "w-1.5 bg-white/45")} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => go(index + 1)} aria-label="Keyingi kitob" className="hidden size-7 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white sm:inline-flex">
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </section>
  );
}

function MyClubs({ summary }: { summary: HomeSummary | undefined }) {
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">Mening klublarim</h2>
        <Link href="/davra" className="text-sm font-semibold text-primary hover:underline">
          Hammasi
        </Link>
      </div>
      {!summary ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-surface-sunken/70" />
          ))}
        </div>
      ) : summary.clubs.length === 0 ? (
        <p className="text-sm text-muted">Hali klubingiz yo&apos;q.</p>
      ) : (
        <ul className="space-y-4">
          {summary.clubs.slice(0, 5).map((c) => (
            <li key={c.club_id}>
              <Link href={paths.club(c.club_id)} className="group flex items-center gap-3">
                <ClubAvatar name={c.club_name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-semibold text-ink group-hover:text-primary">{c.club_name}</span>
                  <span className="block truncate text-xs text-muted">
                    {[c.milestone_label, c.work_title].filter(Boolean).join(" · ") || "Kitob tanlanmagan"}
                  </span>
                  {c.progress != null && <ProgressBar value={c.progress} size="sm" label={`${c.club_name}: jarayon`} className="mt-1.5" />}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ButtonLink href={paths.newClub} variant="dark" block leftIcon={<Plus className="size-4" />} className="mt-5">
        Klub yaratish
      </ButtonLink>
    </Card>
  );
}

function Suggested() {
  const { relationOf, loading } = useClubRelations();
  const [changed, setChanged] = useState<Record<number, "member" | "pending">>({});
  const clubs = useQuery(() => api.clubs.discover({ sort: "popular", size_per_page: 12 }), []);
  const list = (clubs.data?.items ?? []).filter((c) => relationOf(c.id) === "none").slice(0, 3);
  if (loading || clubs.loading || list.length === 0) return null;
  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold text-ink">Sizga mos klublar</h2>
      <ul className="space-y-4">
        {list.map((c) => (
          <li key={c.id} className="flex items-center gap-3">
            <Link href={paths.club(c.id)} className="flex min-w-0 flex-1 items-center gap-3">
              <ClubAvatar name={c.name} src={c.cover} tone={c.cover_tone ?? undefined} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-[0.9375rem] font-semibold text-ink hover:text-primary">{c.name}</span>
                <span className="block truncate text-xs text-muted">{clubMeta({ club_type: c.club_type, member_count: c.member_count })}</span>
              </span>
            </Link>
            <JoinButton
              club={c}
              relation={changed[c.id] ?? "none"}
              size="sm"
              redirectOnJoin={false}
              onJoined={(r) => r !== "none" && setChanged((m) => ({ ...m, [c.id]: r }))}
              className="h-8 px-3 text-xs"
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MemberHome() {
  const { user, profile } = useSession();
  const [tab, setTab] = useState<Tab>("all");
  const [pages, setPages] = useState(1);
  const summary = useQuery(() => api.feed.summary(), [user?.id]);
  const activity = useQuery(() => api.feed.clubActivity(), [user?.id]);
  const follows = useQuery(() => api.feed.home({ page: 1, size: PAGE * pages }), [user?.id, pages]);
  const firstName = profile?.fullname?.split(" ")[0] ?? user?.username;

  const entries = useMemo<FeedEntry[]>(() => {
    const club: FeedEntry[] = (activity.data ?? []).map((item) => ({ source: "club", item }));
    const followed: FeedEntry[] = (follows.data?.items ?? []).map((item, i) => ({
      source: "follow",
      item,
      key: `f-${item.type}-${item.review_id ?? item.club_id}-${item.actor_id}-${i}`,
    }));
    const all = [...club, ...followed].sort((a, b) => b.item.created_at.localeCompare(a.item.created_at));
    if (tab === "all") return all;
    return all.filter(
      (e) => e.source === "club" && (tab === "events" ? e.item.kind === "event" : DISCUSSION_KINDS.includes(e.item.kind)),
    );
  }, [activity.data, follows.data, tab]);

  const loading = (activity.loading && !activity.data) || (follows.loading && !follows.data);
  const noClubs = summary.data && summary.data.clubs.length === 0;

  return (
    <PageShell
      hero={
        <Container className="flex flex-col gap-6 pt-6 pb-10 sm:pt-10 sm:pb-14 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
          <div className="min-w-0">
            <h1 className="text-[2.25rem] leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-[3.5rem]">
              {greeting()}, {firstName}
            </h1>
            <p className="mt-3 min-h-[1.5em] text-base text-white/90 sm:text-lg">{newsLine(summary.data)}</p>
          </div>
          {summary.data && summary.data.reading.length > 0 && <ReadingCarousel books={summary.data.reading} />}
        </Container>
      }
    >
      <Container className="pt-8 sm:pt-10">
        {user && noClubs && <FirstRun userId={user.id} username={user.username} hasClub={false} />}

        <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
          <section aria-labelledby="feed-title" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 id="feed-title" className="text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]">
                Klublaringizda
              </h2>
              <Segmented label="Lenta turi" options={TABS} value={tab} onChange={setTab} size="sm" />
            </div>

            <div className="flex flex-col gap-3">
              {loading && [0, 1, 2].map((i) => <ItemSkeleton key={i} />)}
              {!loading && entries.map((e) => <FeedItemCard key={e.source === "club" ? e.item.id : e.key} entry={e} />)}
              {!loading && entries.length === 0 && (
                <EmptyState
                  icon={<Newspaper />}
                  title={tab === "events" ? "Yaqin uchrashuvlar yo'q" : "Hozircha yangilik yo'q"}
                  description={
                    tab === "all"
                      ? "Klublarga qo'shiling va kitobxonlarni kuzating — ularning faolligi shu yerda chiqadi."
                      : "Bu turdagi yangiliklar paydo bo'lganda shu yerda ko'rasiz."
                  }
                  action={tab === "all" && <ButtonLink href="/davra" variant="soft">Klublarni ko&apos;rish</ButtonLink>}
                />
              )}
              {tab === "all" && follows.data?.has_next_page && (
                <Button variant="secondary" className="self-center" loading={follows.loading} onClick={() => setPages((p) => p + 1)}>
                  Ko&apos;proq ko&apos;rsatish
                </Button>
              )}
            </div>
          </section>

          <aside className="flex flex-col gap-6 lg:pt-[3.75rem]">
            <MyClubs summary={summary.data} />
            <Suggested />
          </aside>
        </div>
      </Container>
    </PageShell>
  );
}

/** Bosh sahifa: a landing for guests, the feed (K-Feed) for signed-in users. */
export function HomePage() {
  const { status } = useSession();
  if (status === "loading") {
    return (
      <PageShell>
        <FullPageSpinner />
      </PageShell>
    );
  }
  return status === "guest" ? <GuestHome /> : <MemberHome />;
}
