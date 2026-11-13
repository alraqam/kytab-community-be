"use client";

import { Ban, Check, ChevronRight, ExternalLink, FileUp, Link2, Lock, LogOut, MessageSquare, MoreHorizontal, Pencil, Settings, UserPlus, UserRoundX, Users } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Container, PageShell } from "@/components/layout";
import { goalPaceHint } from "@/components/library/goal-card";
import { Stars } from "@/components/library/stars";
import {
  Alert,
  Avatar,
  BookCover,
  Button,
  ButtonLink,
  Card,
  ClubAvatar,
  ConfirmModal,
  DropdownMenu,
  EmptyState,
  ProgressBar,
  ProgressRing,
  Tag,
  useToast,
  type DropdownItem,
} from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { FollowState, GetProfile, MemberRole, ProfileActivity, ProfileOverview, ProfileStats } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatRelative, getParts } from "@/lib/format";
import { paths } from "@/lib/social/paths";
import { LogoutModal } from "@/components/account/logout-modal";
import { IconBubble, LockedPreview, MilestoneTag } from "./bits";
import { FollowButton } from "./follow-button";

const ROLE_LABEL: Record<MemberRole, string> = { club_owner: "Egasi", club_moderator: "Moderator", member: "A'zo" };

type Access = "full" | "followers_only" | "private";

/** "t.me/kitobxon" from "https://t.me/kitobxon/". */
function linkLabel(href: string): string {
  try {
    const u = new URL(href);
    return (u.host.replace(/^www\./, "") + u.pathname).replace(/\/$/, "");
  } catch {
    return href;
  }
}

/** Why GET /profile/{id} refused (403 detail from ProfileManager). */
function accessOf(error: Error | null): Access | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  return error.detail.toLowerCase().includes("follower") ? "followers_only" : "private";
}

/** 19 Profil (K-Profile): own and other people's, without location. `handle` = username or id. */
export function ProfilePage({ handle }: { handle: string }) {
  const resolved = useQuery(() => api.social.resolveUser(decodeURIComponent(handle)), [handle]);

  if (resolved.error instanceof ApiError && resolved.error.status === 404) {
    return (
      <PageShell>
        <Container className="py-16">
          <EmptyState
            icon={<UserRoundX />}
            title="Foydalanuvchi topilmadi"
            description="Havola noto'g'ri yoki akkaunt o'chirilgan."
            action={<ButtonLink href="/">Bosh sahifa</ButtonLink>}
          />
        </Container>
      </PageShell>
    );
  }
  if (resolved.error && resolved.data === undefined) {
    return (
      <PageShell>
        <Container className="py-10">
          <Alert tone="error" action={<Button size="sm" variant="outline" onClick={resolved.reload}>Qayta urinish</Button>}>
            Profilni yuklab bo&apos;lmadi.
          </Alert>
        </Container>
      </PageShell>
    );
  }
  if (resolved.data === undefined) return <ProfileSkeleton />;
  return <Profile userId={resolved.data} handle={decodeURIComponent(handle)} />;
}

function Profile({ userId, handle }: { userId: number; handle: string }) {
  const { user, status } = useSession();
  const self = user?.id === userId;
  const profile = useQuery(() => api.profile.get(userId), [userId]);
  const access: Access | null = profile.data ? "full" : accessOf(profile.error);
  const stats = useQuery(() => (access === "full" ? api.social.stats(userId) : Promise.resolve(null)), [userId, access]);
  const overview = useQuery(() => (access === "full" ? api.social.overview(userId) : Promise.resolve(null)), [userId, access]);
  const followState = useQuery<FollowState>(
    () => (status === "authenticated" && !self ? api.social.followState(userId) : Promise.resolve("none")),
    [userId, status, self],
  );
  const requests = useQuery(() => (self ? api.social.requests() : Promise.resolve([])), [self]);
  const blocks = useQuery(() => (status === "authenticated" && !self ? api.account.blocked() : Promise.resolve([])), [status, self]);
  const block = blocks.data?.find((b) => b.blocked_id === userId) ?? null;

  function reloadAll() {
    profile.reload();
    stats.reload();
    overview.reload();
    followState.reload();
    requests.reload();
    blocks.reload();
  }

  if (!access && profile.error) {
    return (
      <PageShell>
        <Container className="py-10">
          <Alert tone="error" action={<Button size="sm" variant="outline" onClick={profile.reload}>Qayta urinish</Button>}>
            Profilni yuklab bo&apos;lmadi.
          </Alert>
        </Container>
      </PageShell>
    );
  }
  if (!access) return <ProfileSkeleton />;

  const p = profile.data ?? null;
  const name = p?.fullname || p?.username || handle;

  return (
    <PageShell
      hero={
        <ProfileHero
          userId={userId}
          profile={p}
          name={name}
          handle={p?.username ?? handle}
          stats={stats.data ?? null}
          self={self}
          followState={followState.data ?? "none"}
          requestCount={requests.data?.length ?? 0}
          blockId={block?.id ?? null}
          onChanged={reloadAll}
        />
      }
    >
      <Container className="pt-8 sm:pt-10">
        {block ? (
          <EmptyState icon={<Ban />} title="Siz bu foydalanuvchini bloklagansiz" description="U sizga yozolmaydi va faoliyati sizga ko'rinmaydi. Blokni yuqoridagi menyudan olib tashlashingiz mumkin." />
        ) : access !== "full" ? (
          <EmptyState
            icon={<Lock />}
            title={access === "private" ? "Bu profil yopiq" : "Profil faqat kuzatuvchilarga ochiq"}
            description={
              access === "private"
                ? "Foydalanuvchi profilini faqat o'zi ko'radigan qilib qo'ygan."
                : followState.data === "requested"
                  ? "So'rovingiz yuborilgan. Tasdiqlagach, u o'qiyotgan kitoblar, klublari va faolligi ko'rinadi."
                  : "Kuzatish so'rovini yuboring — tasdiqlagach, u o'qiyotgan kitoblar, klublari va faolligi ko'rinadi."
            }
          />
        ) : !overview.data ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-hidden>
            <div className="h-80 animate-pulse rounded-card bg-surface shadow-card" />
            <div className="h-64 animate-pulse rounded-card bg-surface shadow-card" />
          </div>
        ) : (
          <ProfileBody overview={overview.data} profile={p} stats={stats.data ?? null} self={self} />
        )}
      </Container>
    </PageShell>
  );
}

function ProfileHero({
  userId,
  profile,
  name,
  handle,
  stats,
  self,
  followState,
  requestCount,
  blockId,
  onChanged,
}: {
  userId: number;
  profile: GetProfile | null;
  name: string;
  handle: string;
  stats: ProfileStats | null;
  self: boolean;
  followState: FollowState;
  requestCount: number;
  blockId: number | null;
  onChanged(): void;
}) {
  const { status } = useSession();
  const toast = useToast();
  const [confirm, setConfirm] = useState<null | "block" | "logout">(null);
  const since = profile ? getParts(profile.created_at).year : null;
  const listHandle = profile?.username ?? String(userId);

  const chips: ReactNode[] = stats
    ? [
        ...(stats.club_count != null ? [<><b>{stats.club_count}</b> klub</>] : []),
        <><b>{stats.current_year_books_read}</b> kitob shu yil</>,
        <><b>{stats.reviews_written}</b> fikr</>,
      ]
    : [];

  const ownItems: DropdownItem[] = self
    ? [
        { label: "Sozlamalar", icon: <Settings />, href: "/sozlamalar" },
        { label: "Goodreads'dan ko'chirish", icon: <FileUp />, href: "/javon/import" },
      ]
    : [];
  const menu: DropdownItem[] = [
    ...ownItems,
    {
      label: "Havolani nusxalash",
      icon: <Link2 />,
      onSelect: () => {
        navigator.clipboard?.writeText(window.location.href).then(
          () => toast.success("Havola nusxalandi"),
          () => toast.error("Nusxalab bo'lmadi"),
        );
      },
    },
    ...(!self && status === "authenticated"
      ? blockId
        ? [{ label: "Blokdan chiqarish", icon: <Ban />, onSelect: () => unblock() }]
        : [{ label: "Bloklash", icon: <Ban />, danger: true, onSelect: () => setConfirm("block") }]
      : []),
    ...(self ? [{ type: "separator" as const }, { label: "Chiqish", icon: <LogOut />, danger: true, onSelect: () => setConfirm("logout") }] : []),
  ];

  async function unblock() {
    try {
      await api.account.unblock(blockId!);
      toast.success("Blokdan chiqarildi");
      onChanged();
    } catch {
      toast.error("Amalni bajarib bo'lmadi. Qayta urinib ko'ring.");
    }
  }

  return (
    <Container className="relative pt-6 pb-10 sm:pt-10 sm:pb-14">
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:gap-10">
        <span className="inline-flex shrink-0 self-start rounded-full bg-on-hero-soft p-2 md:self-center">
          <Avatar name={name} src={profile?.avatar} variant="white" size="xl" className="size-24 text-4xl sm:size-36 sm:text-6xl" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold tracking-tight break-words sm:text-6xl">{name}</h1>
          <p className="mt-2 text-[0.9375rem] text-on-dark/80 sm:text-base">
            @{handle}
            {since && ` · ${since}-yildan beri`}
          </p>
          {profile?.bio && <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-on-dark/90 sm:text-[1.0625rem]">{profile.bio}</p>}
          {!!profile?.links?.length && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
              {profile.links.map((href) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 text-sm font-semibold text-on-dark/90 hover:text-on-dark hover:underline">
                    <ExternalLink className="size-3.5" aria-hidden />
                    {linkLabel(href)}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {stats && (
            <div className="mt-5 flex flex-wrap gap-2.5">
              <FollowLink href={paths.followers(listHandle)} count={stats.followers_count} label="kuzatuvchi" />
              <FollowLink href={paths.following(listHandle)} count={stats.following_count} label="kuzatmoqda" />
              {self && requestCount > 0 && (
                <Link
                  href="/bildirishnomalar#sorovlar"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-warning-soft px-4 text-sm font-semibold text-warning shadow-card hover:brightness-95"
                >
                  <UserPlus className="size-4" aria-hidden />
                  {requestCount} ta so&apos;rov
                </Link>
              )}
            </div>
          )}
          {chips.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Statistika">
              {chips.map((c, i) => (
                <li key={i} className="inline-flex h-8 items-center gap-1 rounded-full bg-on-hero-soft px-3 text-[0.8125rem] text-on-dark [&_b]:font-bold">
                  {c}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {self ? (
            <ButtonLink href="/sozlamalar" variant="white" leftIcon={<Pencil className="size-4" />}>
              Profilni tahrirlash
            </ButtonLink>
          ) : blockId ? null : (
            <FollowButton
              userId={userId}
              name={name}
              state={followState}
              onChange={onChanged}
              tone="hero"
              followersOnly={profile?.visibility === "followers_only"}
            />
          )}
          <DropdownMenu
            items={menu}
            trigger={(props) => (
              <button {...props} type="button" aria-label="Yana" className="inline-flex size-11 items-center justify-center rounded-full bg-on-hero-soft text-on-dark hover:bg-on-hero-soft-hover">
                <MoreHorizontal className="size-5" />
              </button>
            )}
          />
        </div>
      </div>

      <ConfirmModal
        open={confirm === "block"}
        onClose={() => setConfirm(null)}
        title={`${name}ni bloklaysizmi?`}
        description="U sizni kuzata olmaydi, fikr va postlaringizga javob yozolmaydi. Bloklanganlar ro'yxati Sozlamalarda."
        confirmLabel="Bloklash"
        danger
        onConfirm={async () => {
          try {
            await api.account.block(userId);
            toast.success("Bloklandi");
            onChanged();
          } catch (e) {
            toast.error("Bloklab bo'lmadi. Qayta urinib ko'ring.");
            throw e;
          }
        }}
      />
      <LogoutModal open={confirm === "logout"} onClose={() => setConfirm(null)} />
    </Container>
  );
}

/** "86 kuzatuvchi ›": white pill on the hero, clearly a link. */
function FollowLink({ href, count, label }: { href: string; count: number; label: string }) {
  return (
    <Link
      href={href}
      className="group inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm text-ink shadow-card transition-colors hover:bg-primary-soft"
    >
      <Users className="size-4 text-primary" aria-hidden />
      <b className="font-bold">{count}</b>
      <span className="font-medium text-text">{label}</span>
      <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

function ProfileBody({ overview, profile, stats, self }: { overview: ProfileOverview; profile: GetProfile | null; stats: ProfileStats | null; self: boolean }) {
  const year = new Date().getFullYear();
  const genres = profile?.favorite_genres ?? [];
  const nothing = !overview.reading.length && !overview.clubs.length && !overview.activity.length;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
      <div className="min-w-0 space-y-6">
        {overview.reading.length > 0 && (
          <section>
            <h2 className="mb-4 text-xl font-semibold text-ink sm:text-2xl">Hozir o&apos;qiyapti</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {overview.reading.map((r) => (
                <Card key={r.work_id} padding="sm" className="flex items-center gap-4 sm:p-5">
                  <Link href={paths.book(r.work_id)} className="shrink-0">
                    <BookCover title={r.work_title} size="sm" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={paths.book(r.work_id)} className="block truncate font-semibold text-ink hover:text-primary">
                      {r.work_title}
                    </Link>
                    {r.author && <p className="truncate text-sm text-muted">{r.author}</p>}
                    {r.club_name && r.club_id && (
                      <Link href={paths.club(r.club_id)} className="mt-1.5 block truncate text-[0.8125rem] font-semibold text-primary hover:underline">
                        {[r.club_name, r.milestone_label].filter(Boolean).join(" · ")}
                      </Link>
                    )}
                    {r.progress != null && <ProgressBar value={r.progress} size="sm" label={`${r.work_title}: ${r.progress}%`} className="mt-2" />}
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {overview.clubs.length > 0 && (
          <Card padding="md">
            <h2 className="mb-4 text-xl font-semibold text-ink sm:text-2xl">Klublari</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {overview.clubs.map((c) => (
                <li key={c.club_id}>
                  <Link href={paths.club(c.club_id)} className="flex items-center gap-3 rounded-panel bg-surface-muted p-3 hover:bg-surface-sunken">
                    <ClubAvatar name={c.club_name} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{c.club_name}</span>
                      <span className="text-[0.8125rem] text-muted">{ROLE_LABEL[c.role]}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {overview.activity.length > 0 && (
          <Card padding="md">
            <h2 className="mb-4 text-xl font-semibold text-ink sm:text-2xl">So&apos;nggi faollik</h2>
            <ul className="space-y-5">
              {overview.activity.map((a) => (
                <ActivityItem key={a.id} item={a} />
              ))}
            </ul>
          </Card>
        )}

        {nothing && (
          <EmptyState
            icon={<Users />}
            title={self ? "Profilingiz hali bo'sh" : "Hali faollik yo'q"}
            description={self ? "Klubga qo'shiling yoki kitobni «O'qiyapman» deb belgilang — shu yerda ko'rinadi." : undefined}
            action={self ? <ButtonLink href="/davra">Klublarni ko&apos;rish</ButtonLink> : undefined}
          />
        )}
      </div>

      <aside className={cn("space-y-6", overview.reading.length > 0 && "lg:pt-12")}>
        {stats?.current_year_goal_target ? (
          <Card padding="lg" className="text-center">
            <h2 className="text-lg font-semibold text-ink sm:text-xl">{year} yil maqsadi</h2>
            <div className="mt-5 flex justify-center">
              <ProgressRing
                value={stats.current_year_books_read}
                max={stats.current_year_goal_target}
                size={148}
                stroke={13}
                label={`${stats.current_year_goal_target} tadan ${stats.current_year_books_read} kitob`}
              >
                <span className="text-4xl leading-none">{stats.current_year_books_read}</span>
                <span className="mt-1 text-sm font-medium text-muted">{stats.current_year_goal_target} dan</span>
              </ProgressRing>
            </div>
            <p className="mt-5 text-sm text-muted">{goalPaceHint(stats.current_year_goal_target, stats.current_year_books_read)}</p>
          </Card>
        ) : null}

        {genres.length > 0 && (
          <Card padding="md">
            <h2 className="mb-4 text-lg font-semibold text-ink sm:text-xl">Sevimli janrlar</h2>
            <div className="flex flex-wrap gap-2">
              {genres.map((g, i) => (
                <Tag key={g} tone={i < 3 ? "primary" : "neutral"} size="sm">
                  {g}
                </Tag>
              ))}
            </div>
          </Card>
        )}

        {overview.finished.length > 0 && (
          <Card padding="md">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-ink sm:text-xl">Tugatgan kitoblari</h2>
              <span className="text-[0.9375rem] font-semibold text-primary">{overview.finished_total} ta</span>
            </div>
            <ul className="flex flex-wrap gap-2.5">
              {overview.finished.slice(0, 10).map((b) => (
                <li key={b.work_id}>
                  <Link href={paths.book(b.work_id)} title={b.work_title}>
                    <BookCover title={b.work_title} size="xs" className="h-16 w-11" />
                  </Link>
                </li>
              ))}
            </ul>
            {self && (
              <Link href="/javon" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
                Javonimni ochish
              </Link>
            )}
          </Card>
        )}
      </aside>
    </div>
  );
}

function ActivityItem({ item }: { item: ProfileActivity }) {
  if (item.kind === "reply") {
    return (
      <li className="flex gap-3.5">
        <IconBubble tone="primary" className="bg-surface-muted text-muted">
          {item.locked ? <Lock /> : <MessageSquare />}
        </IconBubble>
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] text-ink">
            <Link href={paths.thread(item.club_id, item.thread_id)} className="hover:text-primary">
              «{item.thread_title}» mavzusida yozdi
            </Link>{" "}
            {item.milestone_label && <MilestoneTag label={item.milestone_label} locked={item.locked} />}
          </p>
          {item.locked ? (
            <LockedPreview className="mt-2" note={item.unlock_page ? `${item.unlock_page}-betga yetganingizda ochiladi` : "Bu bosqichga yetganingizda ochiladi"} />
          ) : (
            item.body && <p className="mt-2 rounded-panel bg-surface-muted px-4 py-3 text-[0.9375rem] text-text">{item.body}</p>
          )}
          <p className="mt-1.5 text-[0.8125rem] text-muted">
            {formatRelative(item.created_at)} ·{" "}
            <Link href={paths.club(item.club_id)} className="hover:text-primary">
              {item.club_name}
            </Link>
          </p>
        </div>
      </li>
    );
  }
  if (item.kind === "finished") {
    return (
      <li className="flex gap-3.5">
        <IconBubble tone="success">
          <Check />
        </IconBubble>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[0.9375rem] text-ink">
            <Link href={paths.book(item.work_id)} className="hover:text-primary">
              «{item.work_title}»ni tugatdi
            </Link>
            {item.rating != null && <Stars value={item.rating} size="sm" />}
          </p>
          <p className="mt-1 text-[0.8125rem] text-muted">{formatRelative(item.created_at)}</p>
        </div>
      </li>
    );
  }
  return (
    <li className="flex gap-3.5">
      <IconBubble tone="primary">
        <Users />
      </IconBubble>
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] text-ink">
          <Link href={paths.club(item.club_id)} className="hover:text-primary">
            «{item.club_name}» klubiga qo&apos;shildi
          </Link>
        </p>
        <p className="mt-1 text-[0.8125rem] text-muted">{formatRelative(item.created_at)}</p>
      </div>
    </li>
  );
}

function ProfileSkeleton() {
  return (
    <PageShell
      hero={
        <Container className="pt-6 pb-14 sm:pt-10" aria-hidden>
          <div className="flex items-center gap-8">
            <span className="size-24 animate-pulse rounded-full bg-on-hero-soft sm:size-36" />
            <div className="flex-1 space-y-3">
              <span className="block h-10 w-2/3 animate-pulse rounded-lg bg-on-hero-soft" />
              <span className="block h-4 w-1/3 animate-pulse rounded bg-on-hero-soft" />
            </div>
          </div>
        </Container>
      }
    >
      <Container className="pt-10">
        <div className="h-64 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />
      </Container>
    </PageShell>
  );
}
