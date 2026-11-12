import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckEmail } from "@/components/auth/check-email";
import { FullPageSpinner, GuestOnly } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Pochtani tekshiring" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <GuestOnly>
        <CheckEmail />
      </GuestOnly>
    </Suspense>
  );
}
