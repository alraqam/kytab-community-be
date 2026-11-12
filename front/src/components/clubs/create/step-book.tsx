"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { BookCover, Card, EmptyState, Input } from "@/components/ui";
import { api, type GetWork } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import type { ClubDraft } from "@/lib/clubs/create";
import { cn } from "@/lib/cn";

interface StepBookProps {
  draft: ClubDraft;
  set(patch: Partial<ClubDraft>): void;
  showErrors: boolean;
}

const authorsOf = (w: GetWork) => w.authors.map((a) => a.name).join(", ") || null;

/** Step 2 (our design): pick the first book from the catalog. */
export function StepBook({ draft, set, showErrors }: StepBookProps) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [picking, setPicking] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const results = useQuery(() => api.works.search(debounced), [debounced]);

  async function pick(w: GetWork) {
    setPicking(w.id);
    let pages = 300;
    try {
      const editions = await api.works.editions(w.id);
      const best = editions.find((e) => e.is_primary && e.pages_count) ?? editions.find((e) => e.pages_count);
      if (best?.pages_count) pages = best.pages_count;
    } catch {
      /* keep the default; it can be edited on the next step */
    }
    set({ book: { workId: w.id, title: w.canonical_title, author: authorsOf(w), pages }, skipBook: false, schedule: { ...draft.schedule, rows: [] } });
    setPicking(null);
  }

  return (
    <Card padding="lg">
      <h2 className="text-2xl font-semibold text-ink">Birinchi kitob</h2>
      <p className="mt-1 text-[0.9375rem] text-muted">Klub hozir nima o&apos;qiydi? Kitobni keyin ham almashtirish mumkin.</p>

      <Input
        className="mt-6"
        leftIcon={<Search className="size-4" />}
        placeholder="Kitob nomi yoki muallif"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Kitob yoki muallif"
      />

      {showErrors && !draft.book && (
        <p className="mt-3 text-sm text-danger" role="alert">
          Kitob tanlang yoki pastdagi &ldquo;Keyinroq tanlayman&rdquo; tugmasini bosing.
        </p>
      )}

      <ul className="mt-5 flex flex-col gap-2" aria-label="Topilgan kitoblar" aria-busy={results.loading}>
        {results.data?.map((w) => {
          const selected = draft.book?.workId === w.id;
          return (
            <li key={w.id}>
              <button
                type="button"
                onClick={() => pick(w)}
                aria-pressed={selected}
                disabled={picking !== null}
                className={cn(
                  "flex w-full items-center gap-4 rounded-2xl border px-4 py-3 text-left transition-colors",
                  selected ? "border-primary bg-primary-soft/50 ring-1 ring-primary" : "border-border bg-surface hover:border-border-strong",
                )}
              >
                <BookCover title={w.canonical_title} src={w.cover_url} size="xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-semibold text-ink">{w.canonical_title}</span>
                  <span className="block truncate text-sm text-muted">{authorsOf(w) ?? "Muallif noma'lum"}</span>
                </span>
                {selected && (
                  <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                    <Check className="size-4" strokeWidth={3} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {results.data?.length === 0 && (
        <EmptyState
          variant="plain"
          title="Kitob topilmadi"
          description="Boshqa nom bilan qidiring. Katalogda yo'q kitobni keyinroq kutubxonachilarga taklif qilishingiz mumkin."
        />
      )}
    </Card>
  );
}
