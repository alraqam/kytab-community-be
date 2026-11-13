import type { Metadata } from "next";
import { Suspense } from "react";
import { ShelfPage } from "@/components/library/shelf-page";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Mening javonim" };

/** 20 Mening javonim (K-Shelf). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        <ShelfPage />
      </RequireAuth>
    </Suspense>
  );
}
