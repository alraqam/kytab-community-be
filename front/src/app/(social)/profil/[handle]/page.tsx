import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfilePage } from "@/components/social/profile-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Profil" };

/** 19 Profil (K-Profile). `handle` = username or user id. */
export default function Page({ params }: PageProps<"/profil/[handle]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ handle }) => (
        <ProfilePage handle={handle} />
      ))}
    </Suspense>
  );
}
