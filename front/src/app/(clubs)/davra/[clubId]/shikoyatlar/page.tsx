import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportsPage } from "@/components/clubs/room/reports-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Shikoyatlar" };

/** Club reports and escalation (our design). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <ReportsPage />
    </Suspense>
  );
}
