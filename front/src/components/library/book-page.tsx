"use client";

import { BookMarked, Library, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import {
  Alert,
  BookCover,
  Button,
  ButtonLink,
  Card,
  ClubAvatar,
  EmptyState,
  ProgressBar,
  Tag,
  useToast,
} from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { BookDetail, ShelfDefault, WorkLibraryState } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { useClubRelations } from "@/lib/clubs/use-relations";
import { formatDate, formatNumber } from "@/lib/format";
import { authorNames } from "@/lib/library/catalog";
import { libraryErrorMessage } from "@/lib/library/errors";
import { bookLanguage, formatRating, STATUS_LABEL } from "@/lib/library/labels";
import { ProgressModal } from "./progress-modal";
import { ReviewModal } from "./review-modal";
import { Reviews } from "./reviews";
import { StatusMenu } from "./status-menu";
import { ShelvesModal } from "./shelves-modal";
import { Stars } from "./stars";

/** 22 Kitob sahifasi (K-Book). */
export function BookPage({ workId }: { workId: number }) {
  const detail = useQuery(() => api.library.books.get(workId), [workId]);

  if (detail.error instanceof ApiError && detail.error.status === 404) {
    return (
      <PageShell>
        <Container className="py-16">
          <EmptyState
            icon={<Library />}
            title="Kitob topilmadi"
            description="Bu kitob katalogda yo'q yoki olib tashlangan."
            action={<ButtonLink href="/kitoblar">Katalogga qaytish</ButtonLink>}
          />
        </Container>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <Container className="pt-4 pb-4 sm:pt-6">
        <BackLink href="/kitoblar">Kitoblar</BackLink>
        {detail.error && !detail.data ? (
          <Alert tone="error" className="mt-6" action={<Button size="sm" variant="outline" onClick={detail.reload}>Qayta urinish</Button>}>
            Kitobni yuklab bo&apos;lmadi.
          </Alert>
        ) : !detail.data ? (
          <div className="mt-6 h-96 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />
        ) : (
          <BookView book={detail.data} onReload={detail.reload} />
        )}
      </Container>
    </PageShell>
  );
}

function BookView({ book, onReload }: { book: BookDetail; onReload(): void }) {
  const { work, edition, rating } = book;
  const { status: session } = useSession();
  const toast = useToast();
  const state = useQuery(
    () => (session === "authenticated" ? api.library.shelves.state(work.id) : Promise.resolve(null)),
    [work.id, session],
  );
  const pace = useQuery(
    () => (state.data?.status === "currently_reading" ? api.library.progress.pace(work.id) : Promise.resolve(null)),
    [work.id, state.data?.status, state.data?.progress?.pages_read],
  );
  const [modal, setModal] = useState<null | "progress" | "review" | "finished" | "shelves">(null);
  const [reviewsVersion, setReviewsVersion] = useState(0);

  const lib: WorkLibraryState | null = state.data ?? null;
  const author = authorNames(work);
  const pages = edition?.pages_count ?? null;
  const year = edition?.published_year ?? null;
  const progress = lib?.progress ?? null;

  function refreshAll() {
    state.reload();
    onReload();
    setReviewsVersion((v) => v + 1);
  }

  async function setStatus(next: ShelfDefault | null) {
    try {
      const prev = lib?.status ?? null;
      await api.library.shelves.setStatus(work.id, next);
      state.reload();
      onReload();
      if (next === "read" && prev !== "read" && !lib?.my_review) setModal("finished");
      else if (next) toast.success(`«${STATUS_LABEL[next]}» javoniga qo'shildi`);
      else toast.success("Javondan olib tashlandi");
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    }
  }

  /** After the reading period is closed: "rate and review" prompt, unless already reviewed. */
  function afterFinish() {
    state.reload();
    onReload();
    if (lib?.my_review) toast.success("Kitob «O'qiganman» javoniga o'tdi");
    else setModal("finished");
  }

  async function finish() {
    try {
      await api.library.progress.finish(work.id);
      afterFinish();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    }
  }

  const tags = [work.genres[0]?.name, work.genres[1]?.name, year ? String(year) : null, pages ? `${pages} bet` : null].filter(Boolean) as string[];

  return (
    <>
      <Card padding="none" className="mt-6 p-5 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:gap-10">
          <div className="flex justify-center self-start rounded-[1.75rem] bg-surface-muted px-6 py-5 max-sm:self-stretch sm:px-12 sm:py-10">
            <BookCover title={work.canonical_title} author={work.authors[0]?.name} src={work.cover_url} size="xl" className="h-40 w-28 text-base sm:h-72 sm:w-52 sm:text-2xl" />
          </div>
          <div className="min-w-0 flex-1">
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {tags.map((t) => (
                  <Tag key={t} size="xs">
                    {t}
                  </Tag>
                ))}
              </div>
            )}
            <h1 className="mt-3 text-[1.75rem] leading-tight font-bold tracking-tight text-ink sm:text-5xl">{work.canonical_title}</h1>
            <p className="mt-2 text-base font-semibold sm:text-lg">
              {work.authors.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ", "}
                  <Link href={`/kitoblar/muallif/${a.id}`} className="text-primary hover:underline">
                    {a.name}
                  </Link>
                </span>
              ))}
            </p>
            {work.series.length > 0 && (
              <p className="mt-1 text-sm text-muted">
                Turkum:{" "}
                {work.series.map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && ", "}
                    <Link href={`/kitoblar/turkum/${s.id}`} className="font-semibold text-ink hover:text-primary">
                      {s.name}
                    </Link>
                  </span>
                ))}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.9375rem]">
              {rating.count > 0 ? (
                <a href="#fikrlar" className="inline-flex items-center gap-2 hover:underline">
                  <Stars value={rating.average ?? 0} size="md" />
                  <span className="font-bold text-ink">{formatRating(rating.average)}</span>
                  <span className="text-muted">{formatNumber(rating.count)} baho</span>
                </a>
              ) : (
                <span className="text-muted">Hali baho yo&apos;q</span>
              )}
              {book.shelved_count != null && (
                <>
                  <span aria-hidden className="text-subtle">
                    •
                  </span>
                  <span className="font-semibold text-ink">{formatNumber(book.shelved_count)} kitobxon javonida</span>
                </>
              )}
            </div>
            {work.description && <p className="mt-4 line-clamp-3 max-w-2xl max-sm:hidden text-[0.9375rem] leading-relaxed text-text">{work.description}</p>}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <StatusMenu
                size="md"
                emphasis
                status={lib?.status ?? null}
                onChange={setStatus}
                extraItems={[
                  {
                    label: lib?.custom_shelf_ids.length ? `Javonlarim (${lib.custom_shelf_ids.length})…` : "Javonlarimga qo'shish…",
                    icon: <BookMarked />,
                    onSelect: () => setModal("shelves"),
                  },
                ]}
              />
              {lib && lib.custom_shelf_ids.length > 0 && <CustomShelfNames ids={lib.custom_shelf_ids} />}
            </div>

            {lib?.status === "currently_reading" && (
              <div className="mt-5 max-w-xl rounded-panel bg-surface-muted p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex justify-between gap-3 text-sm">
                      <span className="font-semibold text-ink">
                        {progress?.percent != null ? `${progress.percent}%` : progress?.pages_read ? `${progress.pages_read}-bet` : "Boshlanmagan"}
                      </span>
                      {(progress?.total_pages ?? pages) && (
                        <span className="text-muted">
                          {progress?.pages_read ?? 0} / {progress?.total_pages ?? pages} bet
                        </span>
                      )}
                    </div>
                    <ProgressBar value={progress?.pages_read ?? 0} max={progress?.total_pages ?? pages ?? 100} label="O'qish jarayoni" />
                  </div>
                  <Button size="sm" onClick={() => setModal("progress")}>
                    Betni belgilash
                  </Button>
                </div>
                {pace.data && (
                  <p className="mt-2.5 text-[0.8125rem] text-muted">
                    Kuniga ~{Math.round(pace.data.pages_per_day)} bet · shu sur&apos;atda {formatDate(pace.data.projected_finish_date)} kuni tugatasiz
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <ButtonLink href={`/davra/katalog?q=${encodeURIComponent(work.canonical_title)}`} variant="dark" leftIcon={<Users className="size-4" />}>
                Klub bilan o&apos;qish
              </ButtonLink>
            </div>
          </div>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Card padding="md">
            <h2 className="text-xl font-semibold text-ink sm:text-2xl">Ma&apos;lumotlar</h2>
            {work.description ? (
              <p className="mt-4 text-[0.9375rem] leading-relaxed whitespace-pre-line text-text">{work.description}</p>
            ) : (
              <p className="mt-4 text-[0.9375rem] text-muted">Tavsif hali qo&apos;shilmagan.</p>
            )}
            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Fact label="Muallif" value={author || null} />
              <Fact label="Birinchi nashr" value={year ? String(year) : null} />
              <Fact label="Janr" value={work.genres.map((g) => g.name).join(", ") || null} />
              <Fact label="Sahifalar" value={pages ? String(pages) : null} />
              <Fact label="Nashriyot" value={edition?.publisher ?? null} />
              <Fact label="Til" value={bookLanguage(edition?.language ?? work.primary_language)} />
            </dl>
          </Card>

          <Reviews
            workId={work.id}
            summary={rating}
            myReview={lib?.my_review ?? null}
            onWrite={() => setModal("review")}
            version={reviewsVersion}
            onChanged={refreshAll}
          />
        </div>

        <aside className="space-y-6">
          <ClubsReading workId={work.id} />
          <SimilarBooks workId={work.id} />
        </aside>
      </div>

      <ProgressModal
        open={modal === "progress"}
        onClose={() => setModal(null)}
        workId={work.id}
        title={work.canonical_title}
        cover={work.cover_url}
        progress={progress}
        totalPages={pages}
        onSaved={() => state.reload()}
        onFinish={(closed) => (closed ? afterFinish() : finish())}
      />
      <ReviewModal
        open={modal === "review" || modal === "finished"}
        onClose={() => setModal(null)}
        mode={modal === "finished" ? "finished" : "write"}
        workId={work.id}
        title={work.canonical_title}
        author={author}
        cover={work.cover_url}
        existing={modal === "review" ? lib?.my_review : null}
        onSaved={refreshAll}
      />
      <ShelvesModal
        open={modal === "shelves"}
        onClose={() => setModal(null)}
        workId={work.id}
        title={work.canonical_title}
        shelfIds={lib?.custom_shelf_ids ?? []}
        onChanged={() => state.reload()}
      />
    </>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="rounded-panel bg-surface-muted px-4 py-3">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-1 font-semibold break-words text-ink">{value}</dd>
    </div>
  );
}

function ClubsReading({ workId }: { workId: number }) {
  const clubs = useQuery(() => api.library.books.clubsReading(workId), [workId]);
  const { relationOf } = useClubRelations();
  const list = clubs.data ?? [];
  if (clubs.loading && !clubs.data) return <div className="h-40 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />;
  return (
    <Card padding="md">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-semibold text-ink">Bu kitobni o&apos;qiyotgan klublar</h2>
        {list.length > 0 && (
          <Tag tone="violet" size="xs">
            {list.length}
          </Tag>
        )}
      </div>
      {list.length === 0 ? (
        <div className="text-sm text-muted">
          <p>Hozir hech bir klub bu kitobni o&apos;qimayapti.</p>
          <Link href="/davra/yangi" className="mt-2 inline-block font-semibold text-primary hover:underline">
            O&apos;z klubingizni oching
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => {
            const member = relationOf(c.club_id) === "member";
            return (
              <li key={c.club_id} className="flex items-center gap-3">
                <ClubAvatar name={c.name} src={c.cover} tone={c.cover_tone ?? undefined} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link href={`/davra/${c.club_id}`} className="block truncate font-semibold text-ink hover:text-primary">
                    {c.name}
                  </Link>
                  <p className="truncate text-[0.8125rem] text-muted">
                    {[c.stage_label, c.club_type === "private" ? "Yopiq" : null, `${c.member_count} a'zo`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <ButtonLink
                  href={`/davra/${c.club_id}`}
                  size="sm"
                  variant={member ? "secondary" : c.club_type === "public" ? "primary" : "soft"}
                  className="h-8 px-3 text-[0.8125rem]"
                >
                  {member ? "A'zosiz" : c.club_type === "public" ? "Qo'shilish" : "So'rov"}
                </ButtonLink>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function SimilarBooks({ workId }: { workId: number }) {
  const similar = useQuery(() => api.library.books.similar(workId, 3), [workId]);
  if (!similar.data?.length) return null;
  return (
    <Card padding="md">
      <h2 className="mb-4 text-lg font-semibold text-ink">O&apos;xshash kitoblar</h2>
      <ul className="grid grid-cols-3 gap-3">
        {similar.data.map(({ work }) => (
          <li key={work.id}>
            <Link href={`/kitoblar/${work.id}`} className="group block">
              <BookCover title={work.canonical_title} src={work.cover_url} size="sm" className="h-28 w-full" />
              <span className="mt-2 line-clamp-2 block text-[0.8125rem] leading-snug font-semibold text-ink group-hover:text-primary">
                {work.canonical_title}
              </span>
              <span className="block truncate text-xs text-muted">{authorNames(work, true)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** "O'zbek klassikasi, Qayta o'qiyman" next to the status button. */
function CustomShelfNames({ ids }: { ids: number[] }) {
  const library = useQuery(() => api.library.shelves.overview(), [ids.join(",")]);
  const names = (library.data?.shelves ?? []).filter((s) => ids.includes(s.shelf.id)).map((s) => s.shelf.name);
  if (!names.length) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm text-muted">
      <BookMarked className="size-4 shrink-0" aria-hidden />
      <span className="truncate">
        {library.data!.shelves
          .filter((s) => ids.includes(s.shelf.id))
          .map((s, i) => (
            <span key={s.shelf.id}>
              {i > 0 && ", "}
              <Link href={`/javon/${s.shelf.id}`} className="font-semibold text-ink hover:text-primary">
                {s.shelf.name}
              </Link>
            </span>
          ))}
      </span>
    </span>
  );
}
