"use client";

import { Library, UserRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Alert, Avatar, Button, ButtonLink, Card, EmptyState, Tag } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { BookListItem } from "@/lib/api/types";
import { useQuery, type QueryState } from "@/lib/api/use-query";
import { useShelfStatuses } from "@/lib/library/use-statuses";
import { BookCard, BookCardSkeleton } from "./book-card";
import { StatusMenu } from "./status-menu";

/** Author page (ours): photo or initials, bio, their books and series. */
export function AuthorPage({ authorId }: { authorId: number }) {
  const page = useQuery(() => api.library.authors.page(authorId), [authorId]);
  const data = page.data;
  return (
    <Frame query={page} notFound="Muallif topilmadi">
      {data && (
        <>
          <Card padding="lg" className="mt-6">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              <Avatar name={data.author.name} src={data.author.photo_url} size="xl" className="size-28 text-4xl" />
              <div className="min-w-0 flex-1">
                <Tag tone="primary" size="xs" icon={<UserRound className="size-3" />}>
                  Muallif
                </Tag>
                <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-5xl">{data.author.name}</h1>
                <p className="mt-2 text-[0.9375rem] text-muted">
                  {data.works.length} ta kitob{data.series.length ? ` · ${data.series.length} ta turkum` : ""}
                </p>
                {data.author.bio && <p className="mt-4 max-w-3xl text-[0.9375rem] leading-relaxed whitespace-pre-line text-text">{data.author.bio}</p>}
                {data.series.length > 0 && (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {data.series.map((s) => (
                      <Link
                        key={s.id}
                        href={`/kitoblar/turkum/${s.id}`}
                        className="inline-flex h-9 items-center rounded-full bg-surface-muted px-4 text-sm font-semibold text-ink hover:bg-surface-sunken"
                      >
                        {s.name} turkumi
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>
          <BookGrid title="Kitoblari" books={data.works} />
        </>
      )}
    </Frame>
  );
}

/** Series page (ours): the books of a series in order. */
export function SeriesPage({ seriesId }: { seriesId: number }) {
  const page = useQuery(() => api.library.series.page(seriesId), [seriesId]);
  const data = page.data;
  const authors = [...new Map((data?.works ?? []).flatMap((b) => b.work.authors).map((a) => [a.id, a])).values()];
  return (
    <Frame query={page} notFound="Turkum topilmadi">
      {data && (
        <>
          <div className="mt-6">
            <Tag tone="violet" size="xs" icon={<Library className="size-3" />}>
              Turkum
            </Tag>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-5xl">{data.series.name}</h1>
            <p className="mt-2 text-[0.9375rem] text-muted">
              {data.works.length} ta kitob
              {authors.length > 0 && " · "}
              {authors.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ", "}
                  <Link href={`/kitoblar/muallif/${a.id}`} className="font-semibold text-primary hover:underline">
                    {a.name}
                  </Link>
                </span>
              ))}
            </p>
          </div>
          <BookGrid title="Turkumdagi kitoblar" books={data.works} numbered />
        </>
      )}
    </Frame>
  );
}

function Frame<T>({ query, notFound, children }: { query: QueryState<T>; notFound: string; children: ReactNode }) {
  const missing = query.error instanceof ApiError && query.error.status === 404;
  return (
    <PageShell>
      <Container className="pt-4 sm:pt-6">
        <BackLink href="/kitoblar">Kitoblar</BackLink>
        {missing ? (
          <EmptyState className="mt-6" icon={<Library />} title={notFound} action={<ButtonLink href="/kitoblar">Katalogga qaytish</ButtonLink>} />
        ) : query.error && !query.data ? (
          <Alert tone="error" className="mt-6" action={<Button size="sm" variant="outline" onClick={query.reload}>Qayta urinish</Button>}>
            Sahifani yuklab bo&apos;lmadi.
          </Alert>
        ) : !query.data ? (
          <>
            <div className="mt-6 h-48 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
              {[0, 1, 2, 3, 4].map((i) => (
                <BookCardSkeleton key={i} />
              ))}
            </div>
          </>
        ) : (
          children
        )}
      </Container>
    </PageShell>
  );
}

function BookGrid({ title, books, numbered }: { title: string; books: BookListItem[]; numbered?: boolean }) {
  const { statusOf, set } = useShelfStatuses();
  return (
    <section className="mt-8">
      <h2 className="mb-4 text-xl font-semibold text-ink sm:text-2xl">{title}</h2>
      {books.length === 0 ? (
        <p className="text-[0.9375rem] text-muted">Katalogda hali kitob yo&apos;q.</p>
      ) : (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
          {books.map((book, i) => (
            <li key={book.work.id} className="relative flex">
              {numbered && (
                <span className="absolute top-2 left-2 z-10 inline-flex size-7 items-center justify-center rounded-full bg-dark text-xs font-bold text-on-dark">
                  {i + 1}
                </span>
              )}
              <BookCard
                book={book}
                className="w-full"
                action={<StatusMenu block status={statusOf(book.work.id)} onChange={(s) => set(book.work.id, s)} />}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
