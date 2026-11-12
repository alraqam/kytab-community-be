import type { Metadata } from "next";
import { Suspense } from "react";
import { ClubCatalog } from "@/components/clubs/catalog";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Klublar katalogi" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <ClubCatalog />
    </Suspense>
  );
}
