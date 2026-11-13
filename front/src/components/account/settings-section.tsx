import type { ReactNode } from "react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";

/** One white settings card with a title and a muted description (K-Settings "Umumiy" card). */
export function SettingsSection({
  title,
  description,
  action,
  tone = "default",
  children,
  className,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  tone?: "default" | "danger";
  children?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <Card padding="md" tone={tone === "danger" ? "danger" : "default"} className={cn("sm:p-7", className)}>
      <section aria-labelledby={id}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={id} className={cn("text-xl font-semibold sm:text-[1.375rem]", tone === "danger" ? "text-danger" : "text-ink")}>
              {title}
            </h2>
            {description && <p className="mt-1 text-[0.9375rem] text-muted">{description}</p>}
          </div>
          {action}
        </div>
        {children}
      </section>
    </Card>
  );
}

/** Skeleton for a settings card while data loads. */
export function SectionSkeleton({ height = "h-56" }: { height?: string }) {
  return <Card padding="lg" className={cn("animate-pulse bg-surface-sunken/60 shadow-none", height)} />;
}
