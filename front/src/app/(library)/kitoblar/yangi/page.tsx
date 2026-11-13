import type { Metadata } from "next";
import { Suspense } from "react";
import { SubmitBookPage } from "@/components/library/submit-book";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Kitob taklif qilish" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        <SubmitBookPage />
      </RequireAuth>
    </Suspense>
  );
}
