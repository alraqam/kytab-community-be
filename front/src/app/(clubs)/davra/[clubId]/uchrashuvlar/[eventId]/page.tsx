import type { Metadata } from "next";
import { Suspense } from "react";
import { EventPage } from "@/components/clubs/room/event-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Uchrashuv" };

/** 10 Uchrashuv (K-Event). */
export default function Page({ params }: PageProps<"/davra/[clubId]/uchrashuvlar/[eventId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ eventId }) => (
        <EventPage eventId={Number(eventId)} />
      ))}
    </Suspense>
  );
}
