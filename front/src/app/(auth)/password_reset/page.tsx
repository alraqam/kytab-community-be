import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Yangi parol" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
