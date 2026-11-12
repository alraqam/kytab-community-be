import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const paddings = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
} as const;

const tones = {
  default: "bg-surface shadow-card",
  muted: "bg-surface-muted",
  violet: "bg-violet-soft",
  danger: "bg-surface border border-danger/25",
} as const;

interface CardProps extends ComponentProps<"div"> {
  padding?: keyof typeof paddings;
  tone?: keyof typeof tones;
  /** Smaller radius for nested panels. */
  inset?: boolean;
}

export function Card({ padding = "md", tone = "default", inset, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(inset ? "rounded-panel" : "rounded-card", tones[tone], paddings[padding], className)}
      {...rest}
    />
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 flex flex-wrap items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-[0.9375rem] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
