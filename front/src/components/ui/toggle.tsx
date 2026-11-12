"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

interface ToggleProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label: string;
  description?: string;
  /** Hide the label visually (still read by screen readers). */
  hideLabel?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Switch with an optional label row, as in the club settings. */
export function Toggle({ checked, onChange, label, description, hideLabel, disabled, className }: ToggleProps) {
  const id = useId();
  const sw = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={hideLabel ? label : undefined}
      aria-describedby={description && !hideLabel ? `${id}-d` : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-50",
        checked ? "bg-primary" : "bg-border-strong",
      )}
    >
      <span
        className={cn(
          "inline-block size-5.5 rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-[1.375rem]" : "translate-x-[0.2rem]",
        )}
      />
    </button>
  );

  if (hideLabel) return <span className={className}>{sw}</span>;

  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-[0.9375rem] font-semibold text-ink">{label}</span>
        {description && (
          <span id={`${id}-d`} className="block text-[0.8125rem] text-muted">
            {description}
          </span>
        )}
      </label>
      {sw}
    </div>
  );
}
