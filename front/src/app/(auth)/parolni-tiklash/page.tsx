import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { FullPageSpinner, GuestOnly } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Parolni tiklash" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <GuestOnly>
        <ForgotPasswordForm />
      </GuestOnly>
    </Suspense>
  );
}
