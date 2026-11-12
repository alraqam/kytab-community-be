"use client";

import { Checkbox, Chip, RadioCards, Toggle } from "@/components/ui";
import type { ClubDiscoveryResult, ClubSizeFilter, GetGenre } from "@/lib/api";
import { LANGUAGES } from "@/lib/clubs/labels";
import type { CatalogState } from "@/lib/clubs/catalog-params";
import { cn } from "@/lib/cn";

const SIZE_OPTIONS: { value: ClubSizeFilter; label: string }[] = [
  { value: "any", label: "Farqi yo'q" },
  { value: "lt20", label: "20 gacha" },
  { value: "20to100", label: "20–100" },
  { value: "gt100", label: "100 dan ko'p" },
];

interface CatalogFiltersProps {
  state: CatalogState;
  genres: GetGenre[];
  facets: ClubDiscoveryResult["facets"] | undefined;
  onChange(patch: Partial<CatalogState>): void;
  onClear(): void;
  /** Hide the heading row (the mobile sheet has its own title). */
  bare?: boolean;
}

function FacetCheckbox({ label, count, checked, disabled, onChange }: { label: string; count?: number; checked: boolean; disabled?: boolean; onChange(v: boolean): void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Checkbox checked={checked} onChange={onChange} label={label} disabled={disabled} />
      {count !== undefined && <span className="text-sm text-muted tabular-nums">{count}</span>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-[0.9375rem] font-semibold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/** Sidebar of K-Catalog: type, genre, language, size, "Shu hafta faol". */
export function CatalogFilters({ state, genres, facets, onChange, onClear, bare }: CatalogFiltersProps) {
  const count = (list: { value: string; count: number }[] | undefined, v: string) => list?.find((f) => f.value === v)?.count ?? 0;
  const toggleIn = <T extends string>(arr: T[], v: T, on: boolean) => (on ? [...arr, v] : arr.filter((x) => x !== v));

  return (
    <div className="flex flex-col gap-7">
      {!bare && (
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-ink">Filtrlar</h2>
          <button type="button" onClick={onClear} className="text-[0.9375rem] font-semibold text-primary hover:underline">
            Tozalash
          </button>
        </div>
      )}

      <Group title="Turi">
        {(["public", "private"] as const).map((t) => {
          const checked = state.types.includes(t);
          return (
            <FacetCheckbox
              key={t}
              label={t === "public" ? "Ochiq" : "Yopiq"}
              count={count(facets?.types, t)}
              checked={checked}
              // Keep at least one type checked.
              disabled={checked && state.types.length === 1}
              onChange={(on) => onChange({ types: toggleIn(state.types, t, on), page: 1 })}
            />
          );
        })}
      </Group>

      <Group title="Janr">
        <div className="flex flex-wrap gap-2">
          {genres.map((g) => {
            const selected = state.genres.includes(g.slug);
            return (
              <Chip key={g.id} size="sm" selected={selected} onClick={() => onChange({ genres: toggleIn(state.genres, g.slug, !selected), page: 1 })}>
                {g.name}
              </Chip>
            );
          })}
        </div>
      </Group>

      <Group title="Muhokama tili">
        {LANGUAGES.map((l) => (
          <FacetCheckbox
            key={l.code}
            label={l.label}
            count={count(facets?.languages, l.code)}
            checked={state.languages.includes(l.code)}
            onChange={(on) => onChange({ languages: toggleIn(state.languages, l.code, on), page: 1 })}
          />
        ))}
      </Group>

      <RadioCards
        label="A'zolar soni"
        layout="plain"
        value={state.size}
        onChange={(v) => onChange({ size: v, page: 1 })}
        options={SIZE_OPTIONS}
      />

      <div className={cn("border-t border-border pt-6")}>
        <Toggle
          label="Shu hafta faol"
          description="Oxirgi 7 kunda muhokama bo'lgan"
          checked={state.active}
          onChange={(v) => onChange({ active: v, page: 1 })}
        />
      </div>
    </div>
  );
}
