"use client";

import { ChevronDown, Search } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-field border border-transparent bg-surface-muted px-4 text-[0.9375rem] text-ink placeholder:text-subtle " +
  "transition-colors hover:bg-surface-sunken focus:border-primary focus:bg-surface focus:outline-none " +
  "disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger aria-invalid:bg-danger-soft/40";

interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Shows "15 / 60 belgi" under the control. */
  count?: { value: number; max: number };
  className?: string;
  children(props: { id: string; describedBy?: string; invalid: boolean }): ReactNode;
}

/** Label + control + hint/error/counter. Used by Input, Textarea and Select. */
export function Field({ label, hint, error, count, className, children }: FieldProps) {
  const id = useId();
  const hasNote = hint || error || count;
  const describedBy = hasNote ? `${id}-note` : undefined;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-semibold text-ink">
          {label}
        </label>
      )}
      {children({ id, describedBy, invalid: !!error })}
      {hasNote && (
        <p id={describedBy} className={cn("flex gap-3 text-xs", error ? "text-danger" : "text-muted")}>
          <span className="min-w-0 flex-1">{error ?? hint}</span>
          {count && (
            <span className={cn("shrink-0", count.value > count.max && "text-danger")}>
              {count.value} / {count.max} belgi
            </span>
          )}
        </p>
      )}
    </div>
  );
}

type Common = Omit<FieldProps, "children" | "count"> & { showCount?: boolean };

export function Input({
  label,
  hint,
  error,
  showCount,
  className,
  leftIcon,
  ...rest
}: Common & ComponentProps<"input"> & { leftIcon?: ReactNode }) {
  const count = showCount && rest.maxLength ? { value: String(rest.value ?? "").length, max: rest.maxLength } : undefined;
  return (
    <Field label={label} hint={hint} error={error} count={count} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          {leftIcon && (
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted">{leftIcon}</span>
          )}
          <input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={cn(control, "h-12", leftIcon && "pl-11")}
            {...rest}
          />
        </div>
      )}
    </Field>
  );
}

export function Textarea({ label, hint, error, showCount, className, rows = 4, ...rest }: Common & ComponentProps<"textarea">) {
  const count = showCount && rest.maxLength ? { value: String(rest.value ?? "").length, max: rest.maxLength } : undefined;
  return (
    <Field label={label} hint={hint} error={error} count={count} className={className}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          rows={rows}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(control, "min-h-24 resize-y py-3 leading-relaxed")}
          {...rest}
        />
      )}
    </Field>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

/** Native select (accessible and good on mobile) styled like the design. */
export function Select({
  label,
  hint,
  error,
  className,
  options,
  placeholder,
  ...rest
}: Omit<Common, "showCount"> & ComponentProps<"select"> & { options: SelectOption[]; placeholder?: string }) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <select
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={cn(control, "h-12 cursor-pointer appearance-none pr-10")}
            {...rest}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink" />
        </div>
      )}
    </Field>
  );
}

/**
 * Big pill search bar with an inline submit button ("Klub, kitob yoki muallif…" / "Qidirish").
 */
export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = "Qidirish…",
  buttonLabel = "Qidirish",
  variant = "hero",
  className,
}: {
  value: string;
  onChange(value: string): void;
  onSubmit(value: string): void;
  placeholder?: string;
  buttonLabel?: string;
  /** "hero": tall with a dark button (on the blue hero). "page": shorter, blue button, card shadow. */
  variant?: "hero" | "page";
  className?: string;
}) {
  const page = variant === "page";
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value);
      }}
      className={cn(
        "flex h-14 items-center gap-2 rounded-full bg-surface p-1.5 pl-5",
        page ? "shadow-card sm:h-16 sm:pl-6" : "shadow-pop sm:h-[4.5rem] sm:pl-7",
        className,
      )}
    >
      <Search aria-hidden className="size-5 shrink-0 text-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-subtle focus:outline-none [&::-webkit-search-cancel-button]:hidden",
          page ? "sm:text-[1.0625rem]" : "sm:text-lg",
        )}
      />
      <button
        type="submit"
        className={cn(
          "h-full shrink-0 rounded-full px-5 text-[0.9375rem] font-semibold text-on-dark transition-colors sm:px-8 sm:text-base",
          page ? "bg-primary hover:bg-primary-hover" : "bg-dark hover:bg-dark-hover",
        )}
      >
        {buttonLabel}
      </button>
    </form>
  );
}
