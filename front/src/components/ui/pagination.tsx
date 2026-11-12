"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange(page: number): void;
  className?: string;
}

/** 1 … 4 5 6 … 12, with numbers collapsing on narrow screens. */
function pages(page: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(total - 1, page + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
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
      {pages(page, totalPages).map((p, i) =>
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
            className={cn(
              btn,
              p === page ? "bg-primary text-on-dark" : "text-ink hover:bg-surface",
              Math.abs(p - page) > 1 && p !== 1 && p !== totalPages && "hidden sm:inline-flex",
            )}
          >
            {p}
          </button>
        ),
      )}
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
