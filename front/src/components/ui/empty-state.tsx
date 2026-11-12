import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** "card": white rounded card; "plain": no background. */
  variant?: "card" | "plain";
  className?: string;
}

export function EmptyState({ icon, title, description, action, variant = "card", className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center px-6 py-12 text-center",
        variant === "card" && "rounded-card bg-surface shadow-card",
        className,
      )}
    >
      {icon && (
        <span className="mb-5 inline-flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary [&>svg]:size-7">
          {icon}
        </span>
      )}
      <h3 className="text-lg font-semibold text-ink sm:text-xl">{title}</h3>
      {description && <p className="mt-2 max-w-md text-[0.9375rem] leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
