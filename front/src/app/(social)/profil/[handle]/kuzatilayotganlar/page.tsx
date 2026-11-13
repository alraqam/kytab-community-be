import type { Metadata } from "next";
import { Suspense } from "react";
import { FollowListPage } from "@/components/social/follow-list-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Kuzatilayotganlar" };

export default function Page({ params }: PageProps<"/profil/[handle]/kuzatilayotganlar">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ handle }) => (
        <FollowListPage handle={handle} kind="following" />
      ))}
    </Suspense>
  );
}
