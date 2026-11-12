import type { Metadata } from "next";
import { Suspense } from "react";
import { InviteLanding } from "@/components/clubs/invite-landing";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Klubga taklif", robots: { index: false } };

export default function Page({ params }: PageProps<"/davra/t/[code]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ code }) => (
        <InviteLanding code={decodeURIComponent(code).toUpperCase()} />
      ))}
    </Suspense>
  );
}
