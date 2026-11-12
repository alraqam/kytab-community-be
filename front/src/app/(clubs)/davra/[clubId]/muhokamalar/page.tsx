import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscussionsPage } from "@/components/clubs/room/discussions-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Muhokamalar" };

/** 07 Muhokamalar (K-Discussions). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <DiscussionsPage />
    </Suspense>
  );
}
