import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/** "‹ Qodiriy davrasi" link above page titles. */
export function BackLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2 text-[0.9375rem] font-semibold text-primary hover:underline sm:text-base", className)}
    >
      <ChevronLeft className="size-4" aria-hidden strokeWidth={2.5} />
      {children}
    </Link>
  );
}
