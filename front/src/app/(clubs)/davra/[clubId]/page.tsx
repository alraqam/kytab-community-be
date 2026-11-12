import type { Metadata } from "next";
import { Suspense } from "react";
import { ClubPageStub } from "@/components/clubs/club-page-stub";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Klub" };

export default function Page({ params }: PageProps<"/davra/[clubId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ clubId }) => (
        <ClubPageStub clubId={Number(clubId)} />
      ))}
    </Suspense>
  );
}
