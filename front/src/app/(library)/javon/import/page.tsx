import type { Metadata } from "next";
import { Suspense } from "react";
import { GoodreadsImportPage } from "@/components/library/goodreads-import";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Goodreads'dan ko'chirish" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        <GoodreadsImportPage />
      </RequireAuth>
    </Suspense>
  );
}
