import { Suspense, type ReactNode } from "react";
import { StaffNav, RequireRole, type StaffNeed } from "@/components/staff/staff-shell";
import { Container, PageShell } from "@/components/layout";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

/** Staff area frame: title, section menu on the left, the page on the right (same grid as Sozlamalar). */
export function StaffLayout({ area, need, title, description, children }: { area: "admin" | "librarian"; need: StaffNeed; title: string; description: string; children: ReactNode }) {
  return (
    <PageShell>
      <Container className="pt-6 pb-4 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">{title}</h1>
        <p className="mt-2 text-[0.9375rem] text-muted sm:text-base">{description}</p>

        <div className="mt-6 grid grid-cols-1 items-start gap-5 sm:mt-8 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-6">
          <Suspense fallback={<StaffNav area={area} suspended />}>
            <StaffNav area={area} />
          </Suspense>
          <div className="min-w-0">
            <Suspense fallback={<FullPageSpinner />}>
              <RequireAuth>
                <RequireRole need={need}>{children}</RequireRole>
              </RequireAuth>
            </Suspense>
          </div>
        </div>
      </Container>
    </PageShell>
  );
}
