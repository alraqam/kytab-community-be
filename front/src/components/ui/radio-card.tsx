"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface RadioCardOption<T extends string> {
  value: T;
  label: string;
  description?: ReactNode;
  /** Small right-aligned note: "Tavsiya", "tugagan", "jadval bo'yicha". */
  badge?: ReactNode;
  /** Middle column for row layout ("93–184-bet"). */
  meta?: ReactNode;
  disabled?: boolean;
}

interface RadioCardsProps<T extends string> {
  options: RadioCardOption<NoInfer<T>>[];
  value: T | null;
  onChange(value: NoInfer<T>): void;
  label: string;
  hideLabel?: boolean;
  /** "cards": grid of tiles (Ochiq/Yopiq/Maxfiy). "rows": stacked list (milestones). "plain": bare radio list (filters). */
  layout?: "cards" | "rows" | "plain";
  className?: string;
}

function Dot({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2 bg-surface",
        checked ? "border-primary" : "border-border-strong",
      )}
    >
      {checked && <span className="size-2.5 rounded-full bg-primary" />}
    </span>
  );
}

export function RadioCards<T extends string>({
  options,
  value,
  onChange,
  label,
  hideLabel,
  layout = "cards",
  className,
}: RadioCardsProps<T>) {
  const name = useId();
  if (layout === "plain") {
    return (
      <fieldset className={className}>
        <legend className={cn("mb-3 text-[0.9375rem] font-semibold text-ink", hideLabel && "sr-only")}>{label}</legend>
        <div className="flex flex-col gap-3">
          {options.map((opt) => {
            const checked = opt.value === value;
            return (
              <label
                key={opt.value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md text-[0.9375rem] text-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--c-focus)]",
                  opt.disabled && "cursor-not-allowed opacity-50",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  value={opt.value}
                  checked={checked}
                  disabled={opt.disabled}
                  onChange={() => onChange(opt.value)}
                  className="sr-only"
                />
                <Dot checked={checked} />
                {opt.label}
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  }
  return (
    <fieldset className={className}>
      <legend className={cn("mb-3 text-sm font-semibold text-ink", hideLabel && "sr-only")}>{label}</legend>
      <div className={cn(layout === "cards" ? "grid gap-3 sm:grid-cols-3" : "flex flex-col gap-2")}>
        {options.map((opt) => {
          const checked = opt.value === value;
          return (
            <label
              key={opt.value}
              className={cn(
                "relative cursor-pointer border bg-surface transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--c-focus)]",
                layout === "cards" ? "rounded-panel p-4" : "flex items-center gap-3 rounded-2xl px-4 py-3",
                checked ? "border-primary bg-primary-soft/50 ring-1 ring-primary" : "border-border hover:border-border-strong",
                opt.disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={checked}
                disabled={opt.disabled}
                onChange={() => onChange(opt.value)}
                className="sr-only"
              />
              {layout === "cards" ? (
                <>
                  <span className="flex items-center gap-2.5">
                    <Dot checked={checked} />
                    <span className="text-[0.9375rem] font-semibold text-ink">{opt.label}</span>
                    {opt.badge && <span className="ml-auto text-xs font-semibold text-primary">{opt.badge}</span>}
                  </span>
                  {opt.description && <span className="mt-2 block text-[0.8125rem] leading-relaxed text-muted">{opt.description}</span>}
                </>
              ) : (
                <>
                  <Dot checked={checked} />
                  <span className="w-24 shrink-0 text-[0.9375rem] font-semibold text-ink sm:w-28">{opt.label}</span>
                  {opt.meta && <span className="min-w-0 flex-1 truncate text-sm text-muted">{opt.meta}</span>}
                  {opt.badge && (
                    <span className={cn("ml-auto shrink-0 text-xs font-semibold", checked ? "text-primary" : "text-muted")}>
                      {opt.badge}
                    </span>
                  )}
                </>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
