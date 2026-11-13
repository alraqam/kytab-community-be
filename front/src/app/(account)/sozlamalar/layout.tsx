import { Suspense } from "react";
import { SettingsNav } from "@/components/account/settings-nav";
import { Container, PageShell } from "@/components/layout";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

/** Account settings: section menu on the left, the section's cards on the right (K-Settings layout). */
export default function SettingsLayout({ children }: LayoutProps<"/sozlamalar">) {
  return (
    <PageShell>
      <Container className="pt-6 pb-4 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">Sozlamalar</h1>
        <p className="mt-2 text-[0.9375rem] text-muted sm:text-base">Profil, akkaunt xavfsizligi va maxfiylik. O&apos;zgarishlar saqlanganda darhol kuchga kiradi.</p>

        <div className="mt-6 grid grid-cols-1 items-start gap-5 sm:mt-8 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-6">
          <Suspense fallback={<SettingsNav suspended />}>
            <SettingsNav />
          </Suspense>
          <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
            <Suspense fallback={<FullPageSpinner />}>
              <RequireAuth>{children}</RequireAuth>
            </Suspense>
          </div>
        </div>
      </Container>
    </PageShell>
  );
}
