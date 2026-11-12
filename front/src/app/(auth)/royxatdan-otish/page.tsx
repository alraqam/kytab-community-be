import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/register-form";
import { FullPageSpinner, GuestOnly } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Ro'yxatdan o'tish" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <GuestOnly>
        <RegisterForm />
      </GuestOnly>
    </Suspense>
  );
}
