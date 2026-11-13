"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/ui";
import { api, type GetWork } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { FilterSearch } from "./staff-ui";

/** Search the catalog and pick one work (submissions, merging, linking). */
export function WorkPicker({
  value,
  onChange,
  exclude = [],
  initialQuery = "",
  label = "Asarni qidirish",
}: {
  value: GetWork | null;
  onChange(work: GetWork): void;
  exclude?: number[];
  initialQuery?: string;
  label?: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const [term, setTerm] = useState(initialQuery);
  const works = useQuery(() => api.staff.librarian.works.list(term), [term]);
  const list = (works.data ?? []).filter((w) => !exclude.includes(w.id)).slice(0, 8);

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setTerm(q);
        }}
        className="flex gap-2"
      >
        <FilterSearch
          value={q}
          onChange={(v) => {
            setQ(v);
            if (v.trim().length === 0 || v.trim().length > 2) setTerm(v);
          }}
          label={label}
          placeholder="Asar nomi yoki muallif"
        />
      </form>
      <ul className="mt-3 flex max-h-72 flex-col gap-1 overflow-y-auto" role="listbox" aria-label="Asarlar">
        {works.loading && !works.data && <li className="h-14 animate-pulse rounded-xl bg-surface-muted" />}
        {works.data && list.length === 0 && <li className="px-2 py-3 text-[0.875rem] text-muted">Hech narsa topilmadi.</li>}
        {list.map((w) => {
          const selected = value?.id === w.id;
          return (
            <li key={w.id} role="option" aria-selected={selected}>
              <button
                type="button"
                onClick={() => onChange(w)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                  selected ? "bg-primary-soft" : "hover:bg-surface-muted",
                )}
              >
                <BookCover title={w.canonical_title} src={w.cover_url} size="xs" className="h-12 w-8 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{w.canonical_title}</span>
                  <span className="block truncate text-[0.8125rem] text-muted">
                    {w.authors.map((a) => a.name).join(", ") || "Muallif ko'rsatilmagan"} · #{w.id}
                  </span>
                </span>
                {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
