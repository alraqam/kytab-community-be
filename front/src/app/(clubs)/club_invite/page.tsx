import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailInvitation } from "@/components/clubs/email-invitation";
import { BackLink, Container, PageShell } from "@/components/layout";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Klubga taklif", robots: { index: false } };

/** Path fixed by the backend's invitation email: FRONTEND_URL/club_invite?token=… */
export default function Page() {
  return (
    <PageShell>
      <Container width="narrow" className="pt-2 sm:pt-6">
        <BackLink href="/davra" className="mb-6">
          Klublar
        </BackLink>
        <Suspense fallback={<FullPageSpinner />}>
          <RequireAuth>
            <EmailInvitation />
          </RequireAuth>
        </Suspense>
      </Container>
    </PageShell>
  );
}
