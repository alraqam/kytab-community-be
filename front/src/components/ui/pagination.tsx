"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange(page: number): void;
  className?: string;
}

/**
 * Page numbers with "…" gaps: 1 … 4 5 6 … 12 on wide screens (siblings 1),
 * 1 … 5 … 12 on phones (siblings 0). A gap of a single page shows that page instead.
 */
function pages(page: number, total: number, siblings: number, maxPlain: number): (number | "…")[] {
  if (total <= maxPlain) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, page - siblings);
  const end = Math.min(total - 1, page + siblings);
  if (start === 3) out.push(2);
  else if (start > 3) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end === total - 2) out.push(total - 1);
  else if (end < total - 2) out.push("…");
  out.push(total);
  return out;
}

export function Pagination({ page, totalPages, onChange, className }: PaginationProps) {
  if (totalPages <= 1) return null;
  const btn =
    "inline-flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-[0.9375rem] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40";
  return (
    <nav aria-label="Sahifalar" className={cn("flex items-center justify-center gap-1", className)}>
      <button
        type="button"
        className={cn(btn, "bg-surface text-ink shadow-card hover:bg-surface-muted")}
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Oldingi sahifa"
      >
        <ChevronLeft className="size-4" />
      </button>
      {(
        [
          ["m", pages(page, totalPages, 0, 5), "contents sm:hidden"],
          ["d", pages(page, totalPages, 1, 7), "hidden sm:contents"],
        ] as const
      ).map(([key, list, visibility]) => (
        <span key={key} className={visibility}>
          {list.map((p, i) =>
            p === "…" ? (
              <span key={`e${i}`} className="px-1 text-muted" aria-hidden>
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onChange(p)}
                aria-current={p === page ? "page" : undefined}
                className={cn(btn, p === page ? "bg-primary text-on-dark" : "text-ink hover:bg-surface")}
              >
                {p}
              </button>
            ),
          )}
        </span>
      ))}
      <button
        type="button"
        className={cn(btn, "bg-surface text-ink shadow-card hover:bg-surface-muted")}
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Keyingi sahifa"
      >
        <ChevronRight className="size-4" />
      </button>
    </nav>
  );
}
