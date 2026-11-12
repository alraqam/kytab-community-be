import type { Metadata } from "next";
import { Suspense } from "react";
import { EventsPage } from "@/components/clubs/room/events-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Uchrashuvlar" };

/** Club events list (our design). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <EventsPage />
    </Suspense>
  );
}
