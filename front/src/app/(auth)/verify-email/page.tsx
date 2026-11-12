import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmail } from "@/components/auth/verify-email";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Pochtani tasdiqlash" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <VerifyEmail />
    </Suspense>
  );
}
