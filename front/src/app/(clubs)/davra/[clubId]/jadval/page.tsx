import type { Metadata } from "next";
import { Suspense } from "react";
import { SchedulePage } from "@/components/clubs/room/schedule-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "O'qish jadvali" };

/** 14 O'qish jadvali (K-Schedule). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <SchedulePage />
    </Suspense>
  );
}
