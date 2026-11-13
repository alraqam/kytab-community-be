"use client";

import { Check, ChevronDown } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { DropdownMenu } from "./dropdown";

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
  /** Phones: "wrap" (default) wraps the pills; "dropdown" shows one button that opens the list. */
  mobile?: "wrap" | "dropdown";
  className?: string;
}

/**
 * Pill tab bar ("Mashhur · Yangi ochilgan · …"). Arrow keys move between tabs.
 * On phones the tabs wrap into compact rows (no sideways scrolling); from `sm` up they
 * sit on one line and scroll if they still don't fit.
 */
export function Segmented<T extends string>({ options, value, onChange, label, size = "md", mobile = "wrap", className }: SegmentedProps<T>) {
  if (mobile === "dropdown") {
    const current = options.find((o) => o.value === value) ?? options[0];
    return (
      <>
        <DropdownMenu
          align="start"
          className={cn("w-full sm:hidden", className)}
          items={options.map((o) => ({
            label: o.count != null ? `${o.label} · ${o.count}` : o.label,
            icon: o.value === value ? <Check /> : <span className="inline-block size-4" />,
            onSelect: () => onChange(o.value),
          }))}
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label={`${label}: ${current.label}`}
              className="flex h-12 w-full items-center gap-2 rounded-full bg-surface px-5 text-left text-[0.9375rem] font-semibold text-ink shadow-card"
            >
              <span className="min-w-0 flex-1 truncate">
                {current.label}
                {current.count != null && <span className="ml-1.5 text-muted">{current.count}</span>}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
            </button>
          )}
        />
        <SegmentedTabs options={options} value={value} onChange={onChange} label={label} size={size} className={cn("hidden sm:inline-flex", className)} />
      </>
    );
  }
  return <SegmentedTabs options={options} value={value} onChange={onChange} label={label} size={size} className={className} />;
}

function SegmentedTabs<T extends string>({ options, value, onChange, label, size = "md", className }: Omit<SegmentedProps<T>, "mobile">) {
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
        "inline-flex max-w-full flex-wrap gap-1 rounded-[1.375rem] bg-surface p-1 shadow-card [scrollbar-width:none]",
        "sm:flex-nowrap sm:overflow-x-auto sm:rounded-full sm:p-1.5",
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
              size === "md" ? "h-9 px-3.5 text-sm sm:h-11 sm:px-6 sm:text-[0.9375rem]" : "h-8 px-3 text-[0.8125rem] sm:h-9 sm:px-4 sm:text-sm",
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
