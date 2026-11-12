import Link from "next/link";
import { cn } from "@/lib/cn";

/** Text-only logo "kytab | Davra" until the real logo arrives. Links to the home feed. */
export function Wordmark({ onHero = false, size = "md", className }: { onHero?: boolean; size?: "sm" | "md"; className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Kytab Davra — Bosh sahifa"
      className={cn(
        "inline-flex shrink-0 items-center gap-2 font-bold tracking-tight",
        size === "md" ? "text-[1.375rem] sm:text-[1.625rem]" : "text-xl",
        className,
      )}
    >
      <span className={onHero ? "text-on-dark" : "text-ink"}>kytab</span>
      <span aria-hidden className={cn("h-[0.9em] w-px", onHero ? "bg-white/40" : "bg-border-strong")} />
      <span className={cn("font-semibold", onHero ? "text-on-dark" : "text-primary")}>Davra</span>
    </Link>
  );
}
