import type { Metadata } from "next";
import { Suspense } from "react";
import { MembersPage } from "@/components/clubs/room/members-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "A'zolar" };

/** 13 A'zolar (K-Members). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <MembersPage />
    </Suspense>
  );
}
