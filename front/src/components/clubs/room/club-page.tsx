"use client";

import { BookPlus, ChevronRight, Eye, Flag, Lock, LogOut, MoreHorizontal, Plus, Settings2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { Button, ButtonLink, buttonClasses, Card, ClubAvatar, DropdownMenu, EmptyState, Modal, Segmented, Tag, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { CLUB_TYPE_LABEL, languageLabel } from "@/lib/clubs/labels";
import { loadThreadSummaries } from "@/lib/clubs/threads";
import { JoinButton } from "../join-button";
import { InviteModal } from "./invite-modal";
import { Journey } from "./journey";
import { NotifyMenu } from "./notify-menu";
import { cn } from "@/lib/cn";
import { useClubRoom } from "./room-provider";
import { StaffViewNotice } from "./room-page";
import { EventCard, PollCard, SectionLinks } from "./side-cards";
import { ThreadCard } from "./thread-card";

type Scope = "mine" | "all" | "general";

/** 02 Klub sahifasi (K-Club). */
export function ClubPage() {
  const room = useClubRoom();
  const { status } = useSession();
  const relation = useQuery(() => (status === "authenticated" ? api.clubs.relation(room.clubId) : Promise.resolve("none" as const)), [room.clubId, status, room.role]);
  const settings = useQuery(() => (room.isMember ? api.clubAdmin.settings(room.clubId) : Promise.resolve(null)), [room.clubId, room.isMember]);
  const [invite, setInvite] = useState(false);
  const c = room.club;
  const lang = languageLabel(c.language_codes) || c.language;
  const bookTitle = room.read?.work?.canonical_title ?? room.read?.session.work_title ?? c.current_book?.title ?? null;
  const canInvite = room.isManager || (room.isMember && settings.data?.members_can_invite !== false);

  return (
    <PageShell
      hero={
        <Container className="flex flex-col gap-6 pt-6 pb-12 sm:flex-row sm:items-center sm:gap-8 sm:pt-10 sm:pb-16">
          <ClubAvatar name={c.name} src={c.cover} size="xl" className="size-20 rounded-[1.4rem] text-2xl shadow-card sm:size-44 sm:rounded-[2.5rem] sm:text-5xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-2">
              <Tag tone="hero" icon={c.club_type !== "public" ? <Lock className="size-3" /> : undefined}>
                {CLUB_TYPE_LABEL[c.club_type]} klub
              </Tag>
              {lang && <Tag tone="hero">{lang}</Tag>}
              <Tag tone="hero">{c.member_count} a&apos;zo</Tag>
            </div>
            <h1 className="mt-3 text-[2rem] leading-tight font-bold tracking-tight break-words sm:mt-4 sm:text-6xl">{c.name}</h1>
            {(c.description || bookTitle) && (
              <p className="mt-4 max-w-2xl text-base text-white/90 sm:text-lg">
                {c.description}
                {bookTitle && (
                  <>
                    {" "}
                    Hozir — <b className="font-semibold text-white">{bookTitle}</b>.
                  </>
                )}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2 sm:mt-6 sm:gap-3">
              {room.isMember ? (
                <>
                  {canInvite && (
                    <Button variant="white" size="lg" className="h-11 px-4 text-sm sm:h-14 sm:px-7 sm:text-base" onClick={() => setInvite(true)}>
                      Taklif qilish
                    </Button>
                  )}
                  <NotifyMenu clubId={room.clubId} />
                  <MemberMenu />
                </>
              ) : room.isStaffViewer ? (
                <>
                  <span className={buttonClasses({ variant: "hero", size: "lg", className: "h-11 px-4 text-sm sm:h-14 sm:px-7 sm:text-base gap-2" })} style={{ cursor: "default" }}>
                    <Eye className="size-5" aria-hidden />
                    Xodim sifatida ko&apos;rish
                  </span>
                  <ButtonLink href={`/admin/shikoyatlar?klub=${room.clubId}`} variant="white" size="lg" className="h-11 px-4 text-sm sm:h-14 sm:px-7 sm:text-base" leftIcon={<Flag className="size-5" />}>
                    Shikoyatlar
                  </ButtonLink>
                </>
              ) : (
                relation.data && <JoinButton club={c} relation={relation.data} onJoined={room.reload} size="lg" redirectOnJoin={false} tone="hero" />
              )}
            </div>
          </div>
        </Container>
      }
    >
      <Container className="pt-8 sm:pt-10">
        {room.isStaffViewer && <StaffViewNotice className="mb-6" />}
        {room.canView ? <MemberView /> : <GuestView />}
      </Container>
      <InviteModal open={invite} onClose={() => setInvite(false)} clubId={room.clubId} clubName={c.name} />
    </PageShell>
  );
}

/** "…" next to the hero buttons: manage (owner/moderators) and leave. */
function MemberMenu() {
  const room = useClubRoom();
  const router = useRouter();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    try {
      await api.clubAdmin.leave(room.clubId);
      toast.success("Klubdan chiqdingiz", room.club.name);
      setConfirm(false);
      room.reload();
      router.push("/davra");
    } catch (e) {
      toast.error("Chiqib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu
        items={[
          ...(room.isManager
            ? [
                {
                  label: "Klubni boshqarish",
                  icon: <Settings2 className="size-4" />,
                  href: `/davra/${room.clubId}/azolar`,
                },
              ]
            : []),
          {
            label: "Klubdan chiqish",
            icon: <LogOut className="size-4" />,
            danger: true,
            onSelect: () => setConfirm(true),
          },
        ]}
        trigger={(props) => (
          <Button {...props} variant="hero" size="icon" aria-label="Boshqa amallar" className="size-11 sm:size-14">
            <MoreHorizontal className="size-5" />
          </Button>
        )}
      />
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title="Klubdan chiqasizmi?"
        description={
          room.isOwner
            ? "Siz klub egasisiz. Avval egalikni moderatorga topshiring (Sozlamalar → Xavfli hudud)."
            : "Postlaringiz klubda qoladi. Keyin qaytish uchun yana qo'shilishingiz kerak bo'ladi."
        }
        footer={
          room.isOwner ? (
            <ButtonLink href={`/davra/${room.clubId}/sozlamalar`}>Sozlamalarga o&apos;tish</ButtonLink>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Qolaman
              </Button>
              <Button variant="danger" loading={busy} onClick={leave}>
                Chiqish
              </Button>
            </>
          )
        }
      />
    </>
  );
}

function GuestView() {
  const room = useClubRoom();
  const book = room.club.current_book;
  return (
    <EmptyState
      icon={<Lock />}
      title="Klubga qo'shilgach hammasi ochiladi"
      description={
        book
          ? `Hozir «${book.title}» o'qilmoqda. Muhokamalar, o'qish jadvali va uchrashuvlar a'zolarga ko'rinadi.`
          : "Muhokamalar, o'qish jadvali va uchrashuvlar a'zolarga ko'rinadi."
      }
    />
  );
}

function MemberView() {
  const room = useClubRoom();
  const events = useQuery(() => api.activities.futureEvents(room.clubId), [room.clubId]);
  const poll = useQuery(() => api.activities.activePoll(room.clubId), [room.clubId]);
  const nextEvent = events.data?.[0];

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      {room.read && room.read.milestones.length > 0 ? (
        <Journey />
      ) : (
        <Card padding="lg">
          <EmptyState
            variant="plain"
            className="py-6"
            icon={<BookPlus />}
            title={room.read ? "O'qish jadvali hali tuzilmagan" : "Hozir kitob tanlanmagan"}
            description={
              room.isManager ? "Kitob tanlang va bosqichlarga bo'ling — a'zolar sayohatni boshlaydi." : "Moderatorlar keyingi kitobni tanlashi bilan sayohat boshlanadi."
            }
            action={room.isManager && <ButtonLink href={`/davra/${room.clubId}/jadval`}>O&apos;qish jadvali</ButtonLink>}
          />
        </Card>
      )}

      <DiscussionsPreview
        cards={[
          nextEvent && <EventCard key="event" event={nextEvent} />,
          poll.data && <PollCard key="poll" poll={poll.data} />,
          room.isManager && !nextEvent && events.data && (
            <ButtonLink key="new-event" href={`/davra/${room.clubId}/uchrashuvlar?yangi=1`} variant="soft" leftIcon={<Plus className="size-4" />} className="w-full">
              Uchrashuv belgilash
            </ButtonLink>
          ),
        ].filter(Boolean)}
      />
    </div>
  );
}

/**
 * Discussions with the event / poll cards. Phones: the cards come first as a swipeable row
 * (not stacked full-width), the section links follow the discussions as a small grid.
 */
function DiscussionsPreview({ cards }: { cards: React.ReactNode[] }) {
  const room = useClubRoom();
  const [scope, setScope] = useState<Scope>("mine");
  const read = room.read;
  const mineId = read && room.position.index >= 0 && !room.position.finished ? read.milestones[room.position.index].id : null;

  const list = useQuery(
    () =>
      loadThreadSummaries({
        clubId: room.clubId,
        sessionId: read?.session.id ?? null,
        milestones: read?.milestones ?? [],
        isOpen: room.isOpen,
      }),
    [room.clubId, read?.session.id ?? null, room.progress?.milestone_id ?? null, room.progress?.is_finished ?? false],
  );

  const all = list.data ?? [];
  const mine = all.filter((s) => (mineId ? s.thread.milestone_id === mineId : s.open && !s.thread.is_general));
  const filtered =
    scope === "general"
      ? all.filter((s) => s.thread.is_general)
      : scope === "mine"
        ? // My stage first, then a locked teaser of what is ahead. Right after a progress change the
          // list can still be the old one, so a thread of my new stage may also look locked: skip it.
          [...mine, ...all.filter((s) => !s.open && !mine.includes(s)).slice(0, 1)]
        : all;
  const shown = filtered.slice(0, 3);

  return (
    <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex justify-center lg:col-start-1 lg:row-start-1">
        <Segmented
          size="sm"
          label="Muhokamalar"
          value={scope}
          onChange={setScope}
          options={[
            { value: "mine", label: "Mening bosqichim" },
            { value: "all", label: "Hammasi" },
            { value: "general", label: "Umumiy" },
          ]}
        />
      </div>
      <section aria-label="Muhokamalar" className="lg:col-start-1 lg:row-start-2">
        <div className="flex flex-col gap-3">
          {list.loading && !list.data
            ? Array.from({ length: 3 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-card bg-surface shadow-card" />)
            : shown.map((s) => <ThreadCard key={s.thread.id} summary={s} clubId={room.clubId} variant="card" />)}
          {list.data && shown.length === 0 && (
            <EmptyState
              title="Hali mavzu yo'q"
              description="Birinchi bo'lib fikr bildiring — mavzu bosqichga bog'lanadi va spoylerlardan himoyalanadi."
              action={room.isMember && <ButtonLink href={`/davra/${room.clubId}/muhokamalar/yangi`}>Yangi mavzu</ButtonLink>}
            />
          )}
        </div>
        {list.data && all.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-3">
            <ButtonLink href={`/davra/${room.clubId}/muhokamalar`} variant="soft" rightIcon={<ChevronRight className="size-4" />}>
              Barcha muhokamalar
            </ButtonLink>
            {room.isMember && (
              <ButtonLink href={`/davra/${room.clubId}/muhokamalar/yangi`} variant="ghost" leftIcon={<Plus className="size-4" />}>
                Yangi mavzu
              </ButtonLink>
            )}
          </div>
        )}
      </section>
      <aside aria-label="Uchrashuv va so'rovnoma" className="-order-1 flex min-w-0 flex-col gap-5 lg:order-none lg:col-start-2 lg:row-start-2">
        {cards.length > 0 && (
          <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:scroll-px-6 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0">
            {cards.map((card, i) => (
              <div key={i} className={cn("shrink-0 snap-start lg:w-auto lg:max-w-none", cards.length > 1 ? "w-[82%] max-w-[22rem]" : "w-full")}>
                {card}
              </div>
            ))}
          </div>
        )}
        <div className="hidden lg:block">
          <SectionLinks />
        </div>
      </aside>
      <div className="lg:hidden">
        <SectionLinks />
      </div>
    </div>
  );
}
