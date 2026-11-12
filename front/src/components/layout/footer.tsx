import Link from "next/link";
import { Container } from "./container";
import { FOOTER_NAV } from "./nav";
import { Wordmark } from "./wordmark";

export function SiteFooter() {
  return (
    <footer className="mt-auto pt-16 pb-6 sm:pb-8">
      <Container>
        <div className="flex flex-col gap-5 rounded-card bg-surface px-6 py-6 shadow-card lg:flex-row lg:items-center lg:gap-8 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Wordmark size="sm" />
            <span className="text-[0.9375rem] text-muted">Kitobxonlar hamjamiyati</span>
          </div>
          <nav aria-label="Pastki menyu" className="flex flex-wrap gap-x-6 gap-y-2 lg:mx-auto">
            {FOOTER_NAV.map((l) => (
              <Link key={l.href} href={l.href} className="text-[0.9375rem] font-semibold text-text hover:text-primary">
                {l.label}
              </Link>
            ))}
          </nav>
          <p className="text-[0.9375rem] text-muted">© 2026 Kytab</p>
        </div>
      </Container>
    </footer>
  );
}
