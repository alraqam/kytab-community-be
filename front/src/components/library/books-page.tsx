"use client";

import { BookPlus, Check, ChevronDown, ListFilter, Search, SearchX, SlidersHorizontal, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { Alert, BookCover, Button, ButtonLink, Card, Chip, DropdownMenu, EmptyState, Modal } from "@/components/ui";
import { api } from "@/lib/api";
import type { BookSort, GetGenre } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { authorNames } from "@/lib/library/catalog";
import { useShelfStatuses } from "@/lib/library/use-statuses";
import { BookCard, BookCardSkeleton } from "./book-card";
import { StatusMenu } from "./status-menu";

const PAGE_SIZE = 20;

const SORTS: { value: BookSort; label: string }[] = [
  { value: "popular", label: "Mashhur" },
  { value: "rating", label: "Eng yuqori baho" },
  { value: "newest", label: "Yangi qo'shilgan" },
  { value: "title", label: "Nomi bo'yicha" },
];

/** 21 Kitoblar (K-Books). Reads `?q=`, `?janr=`, `?saralash=`; render inside <Suspense>. */
export function BooksPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const genre = params.get("janr") ?? "";
  const sortParam = params.get("saralash") as BookSort | null;
  const sort: BookSort = SORTS.some((s) => s.value === sortParam) ? sortParam! : "popular";

  const [query, setQuery] = useState(q);
  const [pages, setPages] = useState(1);
  const [filters, setFilters] = useState(false);
  const [searchingMore, setSearchingMore] = useState(false);
  const [moreNote, setMoreNote] = useState<string | null>(null);
  const filterKey = `${q}|${genre}|${sort}`;
  const [shownKey, setShownKey] = useState(filterKey);
  if (shownKey !== filterKey) {
    // New search or filter: start again from the first page.
    setShownKey(filterKey);
    setPages(1);
    setMoreNote(null);
  }

  const genres = useQuery(() => api.genres.list(), []);
  const reading = useQuery(() => api.library.books.readingInClubs(6), []);
  const result = useQuery(
    () => api.library.books.list({ q: q || undefined, genre: genre || undefined, sort, page: 1, size: PAGE_SIZE * pages }),
    [q, genre, sort, pages],
  );
  const { statusOf, set } = useShelfStatuses();

  /** "Boshqa kitoblarni izlash": the backend brings the next Open Library results into the catalog. */
  async function searchMore() {
    const before = result.data?.total_items ?? 0;
    setSearchingMore(true);
    setMoreNote(null);
    try {
      const found = await api.library.books.list({ q, sort, page: 1, size: PAGE_SIZE * (pages + 1), more: true });
      if (found.total_items > before) setPages((p) => p + 1);
      else if (found.can_search_more) setMoreNote("Hozircha yangi kitob topilmadi. Birozdan keyin yana urinib ko'ring.");
      else setMoreNote("Boshqa kitob topilmadi.");
      result.reload();
    } catch {
      setMoreNote("Hozir izlab bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
    } finally {
      setSearchingMore(false);
    }
  }

  function update(patch: { q?: string; janr?: string; saralash?: BookSort }) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v || (k === "saralash" && v === "popular")) next.delete(k);
      else next.set(k, v);
    }
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }

  const pickedGenre = genres.data?.find((g) => g.slug === genre) ?? null;
  const sortLabel = SORTS.find((o) => o.value === sort)!.label;

  const data = result.data;
  const firstLoad = result.loading && !data;

  return (
    <PageShell>
      <Container className="pt-4 sm:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">Kitoblar</h1>
            <p className="mt-2 text-base text-muted">Kitob haqida o&apos;qing, javoningizga qo&apos;shing yoki klub bilan birga o&apos;qing.</p>
          </div>
        </div>

        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: query.trim() });
          }}
          className="mt-7 flex h-14 items-center gap-2 rounded-full bg-surface p-1.5 pl-5 shadow-card sm:h-16 sm:pl-6"
        >
          <Search aria-hidden className="size-5 shrink-0 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kitob nomi yoki muallif"
            aria-label="Kitob nomi yoki muallif"
            className="h-full min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-subtle focus:outline-none sm:text-[1.0625rem] [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="submit"
            className="h-full shrink-0 rounded-full bg-primary px-5 text-[0.9375rem] font-semibold text-on-dark transition-colors hover:bg-primary-hover sm:px-8 sm:text-base"
          >
            Qidirish
          </button>
        </form>

        {!q && (reading.data?.length ?? 0) > 0 && (
          <Card padding="md" className="mt-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-ink sm:text-2xl">Klublarda hozir o&apos;qilmoqda</h2>
              <Link href="/davra/katalog" className="text-[0.9375rem] font-semibold text-primary hover:underline">
                Klublarni ko&apos;rish
              </Link>
            </div>
            <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:grid lg:grid-cols-6 lg:overflow-visible">
              {reading.data!.map(({ work, club_count }) => (
                <li key={work.id} className="w-36 shrink-0 lg:w-auto">
                  <Link href={`/kitoblar/${work.id}`} className="group block">
                    <span className="flex justify-center rounded-panel bg-surface-muted px-3 py-4 transition-colors group-hover:bg-surface-sunken">
                      <BookCover title={work.canonical_title} src={work.cover_url} size="md" />
                    </span>
                    <span className="mt-3 block truncate font-semibold text-ink group-hover:text-primary">{work.canonical_title}</span>
                    <span className="block truncate text-sm text-muted">{authorNames(work, true)}</span>
                  </Link>
                  <span className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-full bg-violet-soft px-3 text-xs font-semibold text-violet">
                    <Users className="size-3.5" aria-hidden />
                    {club_count} klub o&apos;qimoqda
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <h2 id="books-heading" className="sr-only">
            Kitoblar ro&apos;yxati
          </h2>
          {pickedGenre && (
            <button
              type="button"
              onClick={() => update({ janr: "" })}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold text-ink shadow-card hover:bg-surface-muted"
            >
              {pickedGenre.name}
              <X className="size-3.5" aria-hidden />
              <span className="sr-only">filtrini olib tashlash</span>
            </button>
          )}
          <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto">
            <button
              type="button"
              onClick={() => setFilters(true)}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-surface px-5 text-[0.9375rem] font-semibold text-ink shadow-card hover:bg-surface-muted sm:flex-none"
            >
              <SlidersHorizontal className="size-4" aria-hidden />
              Filtrlar{pickedGenre ? " · 1" : ""}
            </button>
            <DropdownMenu
              className="flex-1 sm:flex-none"
              items={SORTS.map((o) => ({
                label: o.label,
                icon: o.value === sort ? <Check /> : <span className="size-4" />,
                onSelect: () => update({ saralash: o.value }),
              }))}
              trigger={(props) => (
                <button
                  {...props}
                  type="button"
                  aria-label={`Saralash: ${sortLabel}`}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-surface px-5 text-[0.9375rem] font-semibold text-ink shadow-card hover:bg-surface-muted"
                >
                  <ListFilter className="size-4" aria-hidden />
                  {sortLabel}
                  <ChevronDown className="size-4" aria-hidden />
                </button>
              )}
            />
          </div>
        </div>

        <section aria-labelledby="books-heading" className="mt-5">
          {q && data && (
            <p className="mb-4 text-[0.9375rem] text-muted">
              «{q}» bo&apos;yicha {data.total_items} ta kitob topildi.
            </p>
          )}
          {result.error && !data ? (
            <Alert tone="error" action={<Button size="sm" variant="outline" onClick={result.reload}>Qayta urinish</Button>}>
              Kitoblarni yuklab bo&apos;lmadi.
            </Alert>
          ) : firstLoad ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
              {Array.from({ length: PAGE_SIZE }, (_, i) => (
                <BookCardSkeleton key={i} />
              ))}
            </div>
          ) : data && data.items.length === 0 ? (
            <EmptyState
              icon={<SearchX />}
              title="Hech narsa topilmadi"
              description={q ? "Boshqa so'z bilan qidirib ko'ring yoki kitobni katalogga qo'shishni taklif qiling." : "Bu janrda hozircha kitob yo'q."}
              action={
                <div className="flex flex-col items-center gap-3">
                  <div className="flex flex-wrap justify-center gap-3">
                    {data.can_search_more && (
                      <Button variant="white" className="text-ink" loading={searchingMore} leftIcon={<Search className="size-4" />} onClick={searchMore}>
                        Boshqa kitoblarni izlash
                      </Button>
                    )}
                    <ButtonLink href={q ? `/kitoblar/yangi?nomi=${encodeURIComponent(q)}` : "/kitoblar/yangi"} variant="primary" leftIcon={<BookPlus className="size-4" />}>
                      Kitob taklif qilish
                    </ButtonLink>
                  </div>
                  {moreNote && <p role="status" className="text-sm text-muted">{moreNote}</p>}
                </div>
              }
            />
          ) : (
            data && (
              <>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
                  {data.items.map((book) => (
                    <li key={book.work.id} className="flex">
                      <BookCard
                        book={book}
                        className="w-full"
                        action={<StatusMenu block status={statusOf(book.work.id)} onChange={(s) => set(book.work.id, s)} />}
                      />
                    </li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-col items-center gap-4">
                  {data.has_next_page ? (
                    <Button variant="white" size="lg" className="text-ink" loading={result.loading} onClick={() => setPages((p) => p + 1)}>
                      Yana ko&apos;rsatish
                    </Button>
                  ) : (
                    data.can_search_more && (
                      <div className="flex flex-col items-center gap-2 text-center">
                        <p className="text-sm text-muted">Katalogdagi barcha natijalar ko&apos;rsatildi.</p>
                        <Button variant="white" size="lg" className="text-ink" loading={searchingMore} leftIcon={<Search className="size-4" />} onClick={searchMore}>
                          Boshqa kitoblarni izlash
                        </Button>
                      </div>
                    )
                  )}
                  {moreNote && <p role="status" className="text-sm text-muted">{moreNote}</p>}
                  <p className="text-sm text-muted">
                    Kerakli kitob yo&apos;qmi?{" "}
                    <Link href="/kitoblar/yangi" className="font-semibold text-primary hover:underline">
                      Katalogga qo&apos;shishni taklif qiling
                    </Link>
                  </p>
                </div>
              </>
            )
          )}
        </section>
      </Container>

      <FiltersModal
        open={filters}
        onClose={() => setFilters(false)}
        genres={genres.data ?? []}
        genre={genre}
        onApply={(slug) => {
          update({ janr: slug });
          setFilters(false);
        }}
      />
    </PageShell>
  );
}

/** "Filtrlar": genre picker (the catalog API filters by one genre). */
function FiltersModal({
  open,
  onClose,
  genres,
  genre,
  onApply,
}: {
  open: boolean;
  onClose(): void;
  genres: GetGenre[];
  genre: string;
  onApply(slug: string): void;
}) {
  return (
    <Modal open={open} onClose={onClose} size="md" title="Filtrlar">
      {open && <FiltersForm genres={genres} genre={genre} onApply={onApply} />}
    </Modal>
  );
}

function FiltersForm({ genres, genre, onApply }: { genres: GetGenre[]; genre: string; onApply(slug: string): void }) {
  const [picked, setPicked] = useState(genre);
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-ink">Janr</legend>
        <div className="flex flex-wrap gap-2">
          <Chip size="sm" selected={!picked} onClick={() => setPicked("")}>
            Hammasi
          </Chip>
          {genres.map((g) => (
            <Chip key={g.slug} size="sm" selected={picked === g.slug} onClick={() => setPicked(g.slug)}>
              {g.name}
            </Chip>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={() => onApply("")} disabled={!genre && !picked}>
          Tozalash
        </Button>
        <Button onClick={() => onApply(picked)}>Ko&apos;rsatish</Button>
      </div>
    </div>
  );
}
