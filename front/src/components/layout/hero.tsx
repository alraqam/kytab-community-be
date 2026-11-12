import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SiteHeader } from "./header";

/**
 * The blue gradient surface with the large ring (right) and soft blob
 * (bottom-left) from the design. Used by <Hero> and the auth layout.
 */
export function HeroSurface({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <section
      className={cn("relative isolate overflow-hidden text-on-dark", className)}
      style={{
        backgroundImage: "linear-gradient(120deg, var(--c-hero-from) 0%, var(--c-hero-via) 45%, var(--c-hero-to) 100%)",
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -z-10 aspect-square w-[70rem] max-w-none rounded-full"
        style={{ border: "5.5rem solid var(--c-hero-ring)", right: "-38rem", top: "-20rem" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -z-10 aspect-square w-[34rem] max-w-none rounded-full opacity-90"
        style={{ background: "var(--c-hero-blob)", left: "-10rem", bottom: "-20rem" }}
      />
      {children}
    </section>
  );
}

/** Hero card with the header inside it (K-Discover, K-Club). */
export function Hero({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className="px-2 pt-2 sm:px-4 sm:pt-4 lg:px-5 lg:pt-5">
      <HeroSurface className={cn("rounded-[1.75rem] sm:rounded-[2.5rem]", className)}>
        <SiteHeader onHero />
        {children}
      </HeroSurface>
    </div>
  );
}
