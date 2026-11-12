"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedProps<T extends string> {
  options: SegmentOption<NoInfer<T>>[];
  value: T;
  onChange(value: NoInfer<T>): void;
  label: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Pill tab bar ("Mashhur · Yangi ochilgan · …"). Arrow keys move between tabs.
 * Scrolls horizontally on narrow screens instead of wrapping.
 */
export function Segmented<T extends string>({ options, value, onChange, label, size = "md", className }: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent, index: number) {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (index + dir + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1.5 shadow-card [scrollbar-width:none]",
        className,
      )}
    >
      {options.map((opt, i) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "shrink-0 rounded-full font-semibold whitespace-nowrap transition-colors",
              size === "md" ? "h-11 px-5 text-[0.9375rem] sm:px-6" : "h-9 px-4 text-sm",
              active ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted",
            )}
          >
            {opt.label}
            {opt.count != null && <span className="ml-1.5 text-muted">{opt.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
