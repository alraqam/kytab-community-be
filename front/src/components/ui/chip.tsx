import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ChipTone =
  | "neutral"
  | "primary"
  | "primary-solid"
  | "dark"
  | "violet"
  | "success"
  | "warning"
  | "danger"
  | "hero"
  | "outline";

const tones: Record<ChipTone, string> = {
  neutral: "bg-surface-muted text-text",
  primary: "bg-primary-soft text-primary",
  "primary-solid": "bg-primary text-on-dark",
  dark: "bg-dark text-on-dark",
  violet: "bg-violet-soft text-violet",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  hero: "bg-on-hero-soft text-on-dark",
  outline: "bg-surface text-ink border border-border",
};

const sizes = {
  xs: "h-6 px-2.5 text-xs gap-1",
  sm: "h-7 px-3 text-[0.8125rem] gap-1.5",
  md: "h-9 px-4 text-sm gap-1.5",
  lg: "h-11 px-5 text-[0.9375rem] gap-2",
} as const;

interface TagProps extends ComponentProps<"span"> {
  tone?: ChipTone;
  size?: keyof typeof sizes;
  icon?: ReactNode;
}

/** Static label: "2-bosqich", "Faol", "Ochiq klub". */
export function Tag({ tone = "neutral", size = "sm", icon, className, children, ...rest }: TagProps) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full font-semibold whitespace-nowrap", tones[tone], sizes[size], className)}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}

interface ChipProps extends Omit<ComponentProps<"button">, "onChange"> {
  selected?: boolean;
  /** Tone when selected; unselected chips are neutral (or translucent on the hero). */
  selectedTone?: "primary-solid" | "dark" | "white";
  onHero?: boolean;
  size?: keyof typeof sizes;
  icon?: ReactNode;
}

/** Toggleable filter / genre chip. */
export function Chip({
  selected = false,
  selectedTone = "primary-solid",
  onHero = false,
  size = "md",
  icon,
  className,
  children,
  type = "button",
  ...rest
}: ChipProps) {
  const selectedClass =
    selectedTone === "white"
      ? "bg-surface text-primary"
      : selectedTone === "dark"
        ? "bg-dark text-on-dark"
        : "bg-primary text-on-dark";
  const idleClass = onHero
    ? "bg-on-hero-soft text-on-dark hover:bg-on-hero-soft-hover"
    : "bg-surface-muted text-ink hover:bg-surface-sunken";
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center rounded-full font-semibold whitespace-nowrap transition-colors",
        sizes[size],
        selected ? selectedClass : idleClass,
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
