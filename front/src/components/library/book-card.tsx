import Link from "next/link";
import type { ReactNode } from "react";
import { BookCover } from "@/components/ui";
import type { BookListItem } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { authorNames } from "@/lib/library/catalog";
import { RatingBadge } from "./stars";

/** Catalog card (K-Books): cover on a soft panel, title, author, rating · genre, then an action. */
export function BookCard({ book, action, className }: { book: BookListItem; action?: ReactNode; className?: string }) {
  const { work } = book;
  const author = authorNames(work);
  const genre = work.genres[0]?.name;
  return (
    <article className={cn("flex flex-col rounded-card bg-surface p-3 shadow-card sm:p-3.5", className)}>
      <Link href={`/kitoblar/${work.id}`} className="group flex flex-1 flex-col rounded-panel focus-visible:outline-none">
        <span className="flex justify-center rounded-panel bg-surface-muted px-3 py-4 transition-colors group-hover:bg-surface-sunken">
          <BookCover title={work.canonical_title} src={work.cover_url} size="md" className="sm:h-44 sm:w-31" />
        </span>
        <span className="mt-3 px-1">
          <span className="line-clamp-2 block font-semibold text-ink group-hover:text-primary group-focus-visible:underline">
            {work.canonical_title}
          </span>
          {author && <span className="mt-0.5 block truncate text-sm text-muted">{author}</span>}
          <span className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-muted">
            <RatingBadge value={book.rating} className="text-[0.8125rem]" />
            {book.rating != null && genre && <span aria-hidden>·</span>}
            {genre && <span className="truncate">{genre}</span>}
          </span>
        </span>
      </Link>
      {action && <div className="mt-3">{action}</div>}
    </article>
  );
}

export function BookCardSkeleton() {
  return (
    <div className="rounded-card bg-surface p-3.5 shadow-card" aria-hidden>
      <div className="h-48 animate-pulse rounded-panel bg-surface-muted sm:h-52" />
      <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-surface-muted" />
      <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-surface-muted" />
      <div className="mt-4 h-10 animate-pulse rounded-full bg-surface-muted" />
    </div>
  );
}

/** Small cover + title + author link, for rows of books (shelf, similar books, profile). */
export function BookTile({
  workId,
  title,
  author,
  cover,
  footer,
  className,
}: {
  workId: number;
  title: string;
  author?: string | null;
  cover?: string | null;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("w-28 shrink-0 sm:w-30", className)}>
      <Link href={`/kitoblar/${workId}`} className="group block">
        <BookCover title={title} src={cover} size="md" className="h-40 w-full sm:h-44" />
        <span className="mt-2 block truncate text-sm font-semibold text-ink group-hover:text-primary">{title}</span>
        {author && <span className="block truncate text-[0.8125rem] text-muted">{author}</span>}
      </Link>
      {footer}
    </div>
  );
}
