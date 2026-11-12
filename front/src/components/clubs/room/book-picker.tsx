"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { BookCover, Input } from "@/components/ui";
import { api, type GetWork } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";

export const authorsOf = (w: GetWork) => w.authors.map((a) => a.name).join(", ") || null;

interface BookPickerProps {
  selected: number[];
  onToggle(work: GetWork): void;
  /** Works that cannot be picked (already on the ballot…), with the reason shown. */
  disabled?: Record<number, string>;
  label?: string;
}

/** Catalog search with a tappable result list (poll candidates, nominations, the next read). */
export function BookPicker({ selected, onToggle, disabled = {}, label = "Kitob nomi yoki muallif" }: BookPickerProps) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  const results = useQuery(() => api.works.search(debounced), [debounced]);

  return (
    <div>
      <Input leftIcon={<Search className="size-4" />} placeholder={label} aria-label={label} value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto pr-1" aria-label="Topilgan kitoblar" aria-busy={results.loading}>
        {results.data?.map((w) => {
          const on = selected.includes(w.id);
          const reason = disabled[w.id];
          return (
            <li key={w.id}>
              <button
                type="button"
                onClick={() => onToggle(w)}
                aria-pressed={on}
                disabled={!!reason}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55",
                  on ? "border-primary bg-primary-soft/50 ring-1 ring-primary" : "border-border bg-surface hover:border-border-strong",
                )}
              >
                <BookCover title={w.canonical_title} src={w.cover_url} size="xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-semibold text-ink">{w.canonical_title}</span>
                  <span className="block truncate text-sm text-muted">{reason ?? authorsOf(w) ?? "Muallif noma'lum"}</span>
                </span>
                {on && (
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-on-dark">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {results.data?.length === 0 && <li className="px-1 py-4 text-sm text-muted">Kitob topilmadi. Boshqa nom bilan qidiring.</li>}
      </ul>
    </div>
  );
}
