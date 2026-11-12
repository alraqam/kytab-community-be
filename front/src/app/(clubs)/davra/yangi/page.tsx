import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateClubWizard } from "@/components/clubs/create/create-wizard";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Yangi klub" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        <CreateClubWizard />
      </RequireAuth>
    </Suspense>
  );
}
