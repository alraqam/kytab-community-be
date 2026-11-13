"use client";

import { ChevronDown, Eye, Lock, Users } from "lucide-react";
import type { ShelfVisibility } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { VISIBILITY_LABEL, VISIBILITY_OPTIONS } from "@/lib/library/labels";

/**
 * "Kim ko'ra oladi" as a white pill (same height as the tab bar), with an icon for the
 * current setting. A native select sits on top, so it keeps the phone pickers and keyboard.
 * `value` "" = the shelves differ ("Har xil").
 */
export function VisibilityPill({
  value,
  onChange,
  disabled,
  busy,
  className,
}: {
  value: ShelfVisibility | "";
  onChange(v: ShelfVisibility): void;
  disabled?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const Icon = value === "private" ? Lock : value === "followers_only" ? Users : Eye;
  return (
    <label
      className={cn(
        "relative flex h-12 items-center gap-2 rounded-full bg-surface pr-10 pl-4 text-[0.9375rem] font-semibold text-ink shadow-card transition-colors hover:bg-surface-muted focus-within:ring-4 focus-within:ring-[var(--c-focus)] sm:h-14 sm:pl-5",
        busy && "opacity-60",
        className,
      )}
    >
      <Icon className="size-4.5 shrink-0 text-primary" aria-hidden />
      <select
        value={value}
        disabled={disabled || busy}
        onChange={(e) => onChange(e.target.value as ShelfVisibility)}
        aria-label="Kim ko'ra oladi"
        className="absolute inset-0 cursor-pointer appearance-none rounded-full bg-transparent text-transparent focus-visible:outline-none"
      >
        {value === "" && (
          <option value="" disabled>
            Har xil
          </option>
        )}
        {VISIBILITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value} className="text-ink">
            {o.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none whitespace-nowrap">{value ? VISIBILITY_LABEL[value] : "Har xil"}</span>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted" aria-hidden />
    </label>
  );
}

/** Round "…" button that sits next to the pill (same height, same surface). */
export const pillIconButton =
  "inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-card transition-colors hover:bg-surface-muted sm:size-14";
