import type { Metadata } from "next";
import { Suspense } from "react";
import { NewThreadPage } from "@/components/clubs/room/new-thread-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Yangi mavzu" };

/** 08 Yangi mavzu (K-NewThread). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <NewThreadPage />
    </Suspense>
  );
}
