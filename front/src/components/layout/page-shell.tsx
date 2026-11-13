import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AnnouncementBanner } from "./announcement-banner";
import { SiteFooter } from "./footer";
import { SiteHeader } from "./header";
import { Hero } from "./hero";

interface PageShellProps {
  /** Content inside the blue hero. When set, the header renders on the hero. */
  hero?: ReactNode;
  heroClassName?: string;
  children: ReactNode;
  className?: string;
}

/** Header (plain or hero) + main + footer. Every app page uses this. */
export function PageShell({ hero, heroClassName, children, className }: PageShellProps) {
  return (
    <>
      <AnnouncementBanner />
      {hero !== undefined ? <Hero className={heroClassName}>{hero}</Hero> : <SiteHeader />}
      <main id="main" className={cn("flex-1", className)}>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
