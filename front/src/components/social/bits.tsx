import { Lock, Star } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Tag } from "@/components/ui";
import { cn } from "@/lib/cn";
import { dateTile } from "@/lib/format";

/** Round icon next to a feed or notification item (milestone, poll, check). */
export function IconBubble({ children, tone = "primary", className }: { children: ReactNode; tone?: "primary" | "violet" | "success" | "white"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full [&>svg]:size-[1.1rem]",
        tone === "primary" && "bg-primary-soft text-primary",
        tone === "violet" && "bg-surface text-violet",
        tone === "success" && "bg-success-soft text-success",
        tone === "white" && "bg-surface text-primary",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Violet "16 / NOY" tile for events. */
export function DateTile({ date, className }: { date: string; className?: string }) {
  const t = dateTile(date);
  return (
    <span aria-hidden className={cn("inline-flex size-10 shrink-0 flex-col items-center justify-center rounded-xl bg-violet text-on-dark", className)}>
      <span className="text-[0.9375rem] leading-none font-bold">{t.day}</span>
      <span className="mt-0.5 text-[0.5625rem] leading-none font-bold tracking-wide">{t.month}</span>
    </span>
  );
}

/** "🔒 3-bosqich" chip on gated items; plain "2-bosqich" otherwise. */
export function MilestoneTag({ label, locked }: { label: string; locked?: boolean }) {
  return (
    <Tag tone="primary" size="xs" icon={locked ? <Lock className="size-3" aria-hidden /> : undefined} className="align-middle">
      {label}
    </Tag>
  );
}

/**
 * Placeholder for text past the reader's progress: drawn lines (the text is
 * never in the DOM) and a note or link on the right.
 */
export function LockedPreview({ note, href, linkLabel, className }: { note?: string; href?: string; linkLabel?: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-4 rounded-panel bg-surface-sunken/70 px-4 py-4 sm:px-5", className)}>
      <div aria-hidden className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="h-2 w-[88%] rounded-full bg-border-strong/60" />
        <span className="h-2 w-[62%] rounded-full bg-border-strong/60" />
      </div>
      <span className="sr-only">Matn yashirilgan: siz hali bu bosqichga yetmagansiz.</span>
      {href ? (
        <Link href={href} className="shrink-0 text-sm font-semibold text-primary hover:underline">
          {linkLabel}
        </Link>
      ) : (
        note && <span className="max-w-[45%] shrink-0 text-right text-[0.8125rem] text-muted">{note}</span>
      )}
    </div>
  );
}

/** Read-only star rating ("4,5"). */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span role="img" aria-label={`${String(value).replace(".", ",")} yulduz`} className={cn("inline-flex items-center gap-0.5 align-middle", className)}>
      {Array.from({ length: 5 }, (_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-flex size-3.5">
            <Star className="absolute inset-0 size-3.5 text-border-strong" aria-hidden />
            {fill > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className="size-3.5 fill-warning text-warning" aria-hidden />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** Skeleton row for feed / notification lists. */
export function ItemSkeleton() {
  return (
    <div className="flex gap-4 rounded-card bg-surface p-5 shadow-card">
      <span className="size-10 shrink-0 animate-pulse rounded-full bg-surface-sunken" />
      <div className="flex-1 space-y-2.5 py-1">
        <span className="block h-2.5 w-1/4 animate-pulse rounded-full bg-surface-sunken" />
        <span className="block h-3 w-3/4 animate-pulse rounded-full bg-surface-sunken" />
        <span className="block h-3 w-1/2 animate-pulse rounded-full bg-surface-sunken" />
      </div>
    </div>
  );
}
