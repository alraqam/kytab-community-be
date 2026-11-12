import type { Metadata } from "next";
import { Suspense } from "react";
import { TwoFactorForm } from "@/components/auth/two-factor-form";
import { FullPageSpinner, GuestOnly } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Ikki bosqichli tasdiqlash" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <GuestOnly>
        <TwoFactorForm />
      </GuestOnly>
    </Suspense>
  );
}
