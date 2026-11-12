"use client";

import { Eye } from "lucide-react";
import { cn } from "@/lib/cn";

interface SpoilerBlockProps {
  /** Text shown after reveal. If absent the block stays a placeholder (body not loaded yet). */
  revealed: boolean;
  onReveal(): void;
  onHide?(): void;
  /** Number of blurred placeholder lines. */
  lines?: number;
  revealLabel?: string;
  loading?: boolean;
  children?: React.ReactNode;
  className?: string;
}

/**
 * Hidden post body: grey placeholder lines and an "Ochib o'qish" button.
 * Placeholder lines are drawn, not blurred real text, so the body is never
 * in the DOM until the reader chooses to reveal it.
 */
export function SpoilerBlock({
  revealed,
  onReveal,
  onHide,
  lines = 2,
  revealLabel = "Ochib o'qish",
  loading,
  children,
  className,
}: SpoilerBlockProps) {
  if (revealed) {
    return (
      <div className={className}>
        {children}
        {onHide && (
          <button type="button" onClick={onHide} className="mt-3 text-[0.9375rem] font-semibold text-primary hover:underline">
            Qayta yopish
          </button>
        )}
      </div>
    );
  }
  const widths = ["w-[86%]", "w-[72%]", "w-[80%]", "w-[60%]"];
  return (
    <div className={cn("flex items-center gap-4 rounded-panel bg-surface-sunken/70 px-5 py-5 sm:px-6", className)}>
      <div aria-hidden className="flex min-w-0 flex-1 flex-col gap-2.5">
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className={cn("h-2.5 rounded-full bg-border-strong/60 blur-[0.5px]", widths[i % widths.length])} />
        ))}
      </div>
      <span className="sr-only">Spoyler yashirilgan.</span>
      <button
        type="button"
        onClick={onReveal}
        disabled={loading}
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-4 text-[0.9375rem] font-semibold text-primary shadow-card transition-colors hover:bg-primary-soft disabled:opacity-60 sm:px-5"
      >
        <Eye className="size-4.5" aria-hidden />
        <span className="hidden xs:inline">{revealLabel}</span>
        <span className="xs:hidden">Ochish</span>
      </button>
    </div>
  );
}
