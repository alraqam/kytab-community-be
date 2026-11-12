"use client";

import { Plus, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Button, ButtonLink, Card, EmptyState, Modal, Pagination, SearchBar } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { activeFilterCount, catalogQuery, parseCatalog, toDiscoveryParams, type CatalogState } from "@/lib/clubs/catalog-params";
import { LANGUAGES } from "@/lib/clubs/labels";
import { useClubRelations } from "@/lib/clubs/use-relations";
import { ClubCard, ClubCardSkeleton } from "./club-card";
import { CatalogFilters } from "./catalog-filters";

const SORT_OPTIONS = [
  { value: "popular", label: "Mashhur" },
  { value: "newest", label: "Yangi ochilgan" },
  { value: "most_active", label: "Eng faol" },
] as const;

const SIZE_LABEL = { lt20: "20 gacha a'zo", "20to100": "20–100 a'zo", gt100: "100 dan ko'p a'zo" } as const;

/** 04 Klublar katalogi (K-Catalog). Uses URL params, so render it inside <Suspense>. */
export function ClubCatalog() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = useMemo(() => parseCatalog(new URLSearchParams(searchParams.toString())), [searchParams]);
  const [query, setQuery] = useState(state.q);
  const [sheet, setSheet] = useState(false);
  const { relationOf, loading: relLoading } = useClubRelations();
  const { status } = useSession();

  const genres = useQuery(() => api.genres.list(), []);
  const total = useQuery(() => api.clubs.discover({ size_per_page: 1 }).then((r) => r.total_items), []);
  const result = useQuery(() => api.clubs.discover(toDiscoveryParams(state)), [catalogQuery(state)]);

  function update(patch: Partial<CatalogState>) {
    router.replace(`${pathname}${catalogQuery({ ...state, ...patch })}`, { scroll: false });
  }
  function clear() {
    update({ types: ["public", "private"], genres: [], languages: [], size: "any", active: false, page: 1 });
  }

  const data = result.data;
  const genreName = (slug: string) => genres.data?.find((g) => g.slug === slug)?.name ?? slug;
  const chips: { key: string; label: string; remove(): void }[] = [
    ...(state.types.length === 1
      ? [{ key: "type", label: state.types[0] === "public" ? "Ochiq" : "Yopiq", remove: () => update({ types: ["public", "private"], page: 1 }) }]
      : []),
    ...state.genres.map((g) => ({ key: `g-${g}`, label: genreName(g), remove: () => update({ genres: state.genres.filter((x) => x !== g), page: 1 }) })),
    ...state.languages.map((l) => ({
      key: `l-${l}`,
      label: LANGUAGES.find((x) => x.code === l)?.label ?? l,
      remove: () => update({ languages: state.languages.filter((x) => x !== l), page: 1 }),
    })),
    ...(state.size !== "any" ? [{ key: "size", label: SIZE_LABEL[state.size], remove: () => update({ size: "any", page: 1 }) }] : []),
    ...(state.active ? [{ key: "active", label: "Shu hafta faol", remove: () => update({ active: false, page: 1 }) }] : []),
  ];
  const filterCount = activeFilterCount(state);

  const filters = (bare?: boolean) => (
    <CatalogFilters state={state} genres={genres.data ?? []} facets={data?.facets} onChange={update} onClear={clear} bare={bare} />
  );

  return (
    <PageShell>
      <Container className="pt-2 sm:pt-6">
        <BackLink href="/davra">Klublar</BackLink>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">Klublar katalogi</h1>
            <p className="mt-2 text-base text-muted">
              {total.data !== undefined ? `${total.data} ta ochiq va yopiq klub. ` : ""}Maxfiy klublar bu yerda ko&apos;rinmaydi.
            </p>
          </div>
          <ButtonLink href="/davra/yangi" variant="dark" size="lg" leftIcon={<Plus className="size-4" />}>
            Klub yaratish
          </ButtonLink>
        </div>

        <SearchBar
          variant="page"
          className="mt-7"
          value={query}
          onChange={setQuery}
          onSubmit={(q) => update({ q, page: 1 })}
          placeholder="Klub nomi, kitob yoki muallif"
        />

        <div className="mt-6 grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-8">
          <aside aria-label="Filtrlar" className="hidden lg:block">
            <Card padding="lg" className="sticky top-6">
              {filters()}
            </Card>
          </aside>

          <section aria-labelledby="results-count" className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="results-count" className="mr-1 text-xl font-semibold text-ink sm:text-2xl" aria-live="polite">
                {data ? `${data.total_items} ta klub` : "Klublar"}
              </h2>
              {chips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={c.remove}
                  className="inline-flex h-9 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold text-ink shadow-card hover:bg-surface-muted"
                >
                  {c.label}
                  <X className="size-3.5" aria-hidden />
                  <span className="sr-only">filtrini olib tashlash</span>
                </button>
              ))}
              <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto">
                {/* Same look as the sort dropdown next to it. */}
                <button
                  type="button"
                  onClick={() => setSheet(true)}
                  className="inline-flex h-11 flex-1 items-center justify-center sm:w-44 sm:flex-none gap-2 rounded-full bg-surface px-5 text-[0.9375rem] font-medium text-ink shadow-card hover:bg-surface-muted lg:hidden"
                >
                  <SlidersHorizontal className="size-4" aria-hidden />
                  Filtrlar{filterCount ? ` · ${filterCount}` : ""}
                </button>
                <span className="relative flex-1 sm:flex-none">
                    <select
                      value={state.mine ? "mine" : state.sort}
                      onChange={(e) =>
                        e.target.value === "mine"
                          ? update({ mine: true, page: 1 })
                          : update({ mine: false, sort: e.target.value as CatalogState["sort"], page: 1 })
                      }
                      className="h-11 w-full cursor-pointer sm:w-44 appearance-none rounded-full bg-surface pr-10 pl-5 text-[0.9375rem] font-medium text-ink shadow-card focus:outline-none"
                      aria-label="Saralash"
                    >
                      {SORT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                      {(status === "authenticated" || state.mine) && <option value="mine">Mening klublarim</option>}
                    </select>
                    <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                </span>
              </div>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {(result.loading && !data) || relLoading
                ? Array.from({ length: 4 }, (_, i) => <ClubCardSkeleton key={i} />)
                : data?.items.map((c) => <ClubCard key={`${c.id}-${relationOf(c.id)}`} club={c} relation={relationOf(c.id)} />)}
            </div>

            {data && data.total_items === 0 && (
              <EmptyState
                title="Mos klub topilmadi"
                description="Filtrlarni kamaytirib ko'ring yoki o'zingiz yangi klub oching."
                action={
                  <>
                    <Button variant="soft" onClick={clear}>
                      Filtrlarni tozalash
                    </Button>
                    <ButtonLink href="/davra/yangi">Klub yaratish</ButtonLink>
                  </>
                }
              />
            )}
            {result.error && !data && (
              <EmptyState
                title="Klublarni yuklab bo'lmadi"
                description="Internetni tekshirib, qayta urinib ko'ring."
                action={<Button onClick={result.reload}>Qayta urinish</Button>}
              />
            )}

            {data && (
              <Pagination
                className="mt-8"
                page={data.page}
                totalPages={data.total_pages}
                onChange={(p) => {
                  update({ page: p });
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            )}
          </section>
        </div>
      </Container>

      <Modal
        open={sheet}
        onClose={() => setSheet(false)}
        title="Filtrlar"
        footer={
          <>
            <Button variant="secondary" onClick={clear}>
              Tozalash
            </Button>
            <Button onClick={() => setSheet(false)}>{data ? `${data.total_items} ta klubni ko'rsatish` : "Ko'rsatish"}</Button>
          </>
        }
      >
        {filters(true)}
      </Modal>
    </PageShell>
  );
}
