"use client";

import { Star } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

const sizes = { xs: "size-3", sm: "size-3.5", md: "size-4.5", lg: "size-7" } as const;

/** One star filled 0, half or full. */
function StarGlyph({ fill, className }: { fill: 0 | 0.5 | 1; className: string }) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <Star aria-hidden className={cn("absolute inset-0 size-full fill-surface-sunken text-surface-sunken")} strokeWidth={1.5} />
      {fill > 0 && (
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: fill === 1 ? "100%" : "50%" }}>
          <Star aria-hidden className={cn("fill-star text-star", className)} strokeWidth={1.5} />
        </span>
      )}
    </span>
  );
}

const fillFor = (value: number, i: number): 0 | 0.5 | 1 => (value >= i + 1 ? 1 : value >= i + 0.5 ? 0.5 : 0);

/** Read-only stars with half steps: ★★★★½. */
export function Stars({ value, size = "sm", className }: { value: number; size?: keyof typeof sizes; className?: string }) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <span role="img" aria-label={`${rounded} / 5 yulduz`} className={cn("inline-flex items-center gap-0.5", className)}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarGlyph key={i} fill={fillFor(rounded, i)} className={sizes[size]} />
      ))}
    </span>
  );
}

/**
 * Half-star rating input (0.5–5). Click the left half of a star for x.5.
 * Keyboard: arrows change by 0.5, Home/End jump, Delete clears.
 */
export function StarInput({
  value,
  onChange,
  label = "Baho",
  size = "lg",
  className,
}: {
  value: number | null;
  onChange(value: number | null): void;
  label?: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;

  function onKeyDown(e: KeyboardEvent) {
    const cur = value ?? 0;
    let next: number | null | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(5, cur + 0.5);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = cur <= 0.5 ? null : cur - 0.5;
    else if (e.key === "Home") next = 0.5;
    else if (e.key === "End") next = 5;
    else if (e.key === "Delete" || e.key === "Backspace") next = null;
    if (next === undefined) return;
    e.preventDefault();
    onChange(next);
  }

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0.5}
        aria-valuemax={5}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value ? `${value} yulduz` : "Baho berilmagan"}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setHover(null)}
        className="inline-flex gap-1 rounded-lg focus-visible:ring-4 focus-visible:ring-[var(--c-focus)] focus-visible:outline-none"
      >
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="relative inline-flex">
            <StarGlyph fill={fillFor(shown, i)} className={sizes[size]} />
            {[0.5, 1].map((part) => (
              <button
                key={part}
                type="button"
                tabIndex={-1}
                aria-hidden
                onMouseEnter={() => setHover(i + part)}
                onClick={() => onChange(value === i + part ? null : i + part)}
                className={cn("absolute inset-y-0 w-1/2 cursor-pointer", part === 0.5 ? "left-0" : "right-0")}
              />
            ))}
          </span>
        ))}
      </div>
      <span className="min-w-12 text-[0.9375rem] font-semibold text-ink" aria-hidden>
        {shown ? shown.toFixed(1) : "—"}
      </span>
    </div>
  );
}

/** "★ 4.9" as on catalog cards. */
export function RatingBadge({ value, className }: { value: number | null; className?: string }) {
  if (value == null) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 font-semibold text-ink", className)}>
      <Star aria-hidden className="size-3.5 fill-star text-star" strokeWidth={1.5} />
      <span className="sr-only">Baho:</span>
      {value.toFixed(1)}
    </span>
  );
}
