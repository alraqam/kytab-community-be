"use client";

import { useState } from "react";

import { MoreHorizontal, RefreshCw, Search, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Card, DropdownMenu, EmptyState, type DropdownItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { staffErrorMessage } from "@/lib/staff/labels";

/** Page title row used by every staff page. */
/** Rows per page in the staff lists (users, complaints, clubs, audit log). */
export const PAGE_SIZE = 20;

/** Current page of a staff list; goes back to page 1 whenever `key` (the filters) changes. */
export function usePageFor(key: string): [number, (page: number) => void] {
  const [state, setState] = useState({ key, page: 1 });
  const page = state.key === key ? state.page : 1;
  return [page, (next: number) => setState({ key, page: next })];
}

export function StaffHeading({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-[2rem]">{title}</h2>
        {description && <p className="mt-1.5 max-w-2xl text-[0.9375rem] text-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/** Small number tile (K-Settings / reports style). */
export function StatTile({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "warning" | "danger" }) {
  return (
    <Card padding="sm" className="min-w-0 sm:p-5">
      <p className="text-[0.8125rem] font-medium text-muted">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold tracking-tight tabular-nums sm:text-[1.75rem]", tone === "warning" ? "text-warning" : tone === "danger" ? "text-danger" : "text-ink")}>
        {value ?? "…"}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

/** Compact search input for filter rows (the big SearchBar is for public pages). */
export function FilterSearch({ value, onChange, placeholder, label }: { value: string; onChange(v: string): void; placeholder: string; label: string }) {
  return (
    <label className="relative block min-w-0 flex-1 sm:max-w-sm">
      <span className="sr-only">{label}</span>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-full border border-border bg-surface pr-4 pl-10 text-[0.9375rem] text-ink placeholder:text-muted focus-visible:border-primary focus-visible:outline-none"
      />
    </label>
  );
}

/** Small native select for filter rows. */
export function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange(v: NoInfer<T>): void;
  options: { value: NoInfer<T>; label: string }[];
  label: string;
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-11 cursor-pointer rounded-full border border-border bg-surface px-4 text-[0.9375rem] font-medium text-ink focus-visible:border-primary focus-visible:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FilterRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mt-6 flex flex-wrap items-center gap-2.5", className)}>{children}</div>;
}

export function ListSkeleton({ rows = 3, height = "h-24" }: { rows?: number; height?: string }) {
  return (
    <ul className="flex flex-col gap-3" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className={cn("animate-pulse rounded-card bg-surface shadow-card", height)} />
      ))}
    </ul>
  );
}

export function LoadError({ error, onRetry }: { error: Error; onRetry(): void }) {
  return (
    <EmptyState
      icon={<TriangleAlert />}
      title="Ma'lumot yuklanmadi"
      description={staffErrorMessage(error)}
      action={
        <Button variant="secondary" leftIcon={<RefreshCw className="size-4" />} onClick={onRetry}>
          Qayta urinish
        </Button>
      }
    />
  );
}

/** "…" menu for a row. */
export function RowMenu({ label, items }: { label: string; items: DropdownItem[] }) {
  return (
    <DropdownMenu
      items={items}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={label}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <MoreHorizontal className="size-5" />
        </button>
      )}
    />
  );
}
