import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { FullPageSpinner, GuestOnly } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Kirish" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <GuestOnly>
        <LoginForm />
      </GuestOnly>
    </Suspense>
  );
}
